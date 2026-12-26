import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import '../../transport.dart'
    if (dart.library.io) '../../native_transport.dart';

/// Mobile API JSON document.
typedef Json = Map<String, dynamic>;

/// Build version for diagnostics and About.
const appVersion = '0.6.0+12';

/// A recoverable server or transport error with safe UI copy.
class ApiFailure implements Exception {
  /// Error category and short explanation.
  const ApiFailure(this.code, this.message, [this.status = 0]);

  /// Stable code for the session gate.
  final String code;

  /// User-facing description.
  final String message;

  /// HTTP status, or zero when the network failed.
  final int status;
  @override
  String toString() => message;
}

/// One secure random identifier per intended write, shared across uncertain retries.
String requestKey() {
  final random = Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  final h = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return [
    h.substring(0, 8),
    h.substring(8, 12),
    h.substring(12, 16),
    h.substring(16, 20),
    h.substring(20),
  ].join('-');
}

/// HTTPS transport. Never follows redirects or retries a mutation automatically.
class MobileApi {
  /// Uses only the configured origin and reads a refreshed token for each call.
  MobileApi(
    this._token, {
    String origin = const String.fromEnvironment('SPROUTSYNC_API_URL'),
    http.Client? transport,
    String? timeZone,
    this.onDenied,
  }) : _origin = Uri.tryParse(origin),
       _zone = timeZone,
       _http = transport ?? workflowTransport(origin);
  final Uri? _origin;
  final http.Client _http;
  final String? Function() _token;

  /// Clear private navigation if the server revokes a staff session.
  final ValueChanged<ApiFailure>? onDenied;
  final _pending = <String, String>{};
  String? _zone;

  /// Release connections and pending request identifiers on logout.
  void close() {
    _http.close();
    _pending.clear();
  }

  Future<String> _timezone() async {
    try {
      return await const MethodChannel('sproutsync/local')
              .invokeMethod<String>('timezone')
              .timeout(const Duration(milliseconds: 500)) ??
          'Etc/UTC';
    } catch (_) {
      return 'Etc/UTC';
    }
  }

  /// Fetch a view or perform an explicit single write.
  Future<Json> send(
    String route, {
    String method = 'GET',
    Json? body,
    bool guest = false,
    Map<String, String>? query,
  }) async {
    final origin = _origin;
    if (origin == null ||
        origin.scheme != 'https' ||
        origin.host.isEmpty ||
        origin.userInfo.isNotEmpty ||
        origin.hasQuery ||
        origin.hasFragment ||
        !['', '/'].contains(origin.path) ||
        route.split('/').any((p) => p.isEmpty || p == '.' || p == '..')) {
      throw const ApiFailure(
        'CONFIG',
        'This build needs a secure SproutSync server.',
      );
    }
    final token = guest ? null : _token();
    if (!guest && (token == null || token.isEmpty)) {
      throw const ApiFailure('AUTH', 'Please sign in again.', 401);
    }
    final uri = origin.replace(
      pathSegments: ['api', 'v1', 'mobile', ...route.split('/')],
      queryParameters: query,
    );
    final payload = jsonEncode(body);
    final signature = '$route:$payload';
    _zone ??= await _timezone();
    for (int attempt = 0; ; attempt++) {
      final req = http.Request(method, uri)..followRedirects = false;
      req.headers.addAll({
        'Accept': 'application/json',
        'X-Client-Platform': defaultTargetPlatform.name,
        'X-App-Version': appVersion,
        'X-Client-Timezone': _zone!,
        if (token != null) 'Authorization': 'Bearer $token',
        if (method == 'POST')
          'Idempotency-Key': _pending.putIfAbsent(signature, requestKey),
      });
      if (body != null) {
        req.headers['Content-Type'] = 'application/json';
        req.bodyBytes = utf8.encode(payload);
      }
      try {
        final r = await _http
            .send(req)
            .then(http.Response.fromStream)
            .timeout(Duration(seconds: method == 'GET' ? 20 : 30));
        if (method == 'GET' &&
            attempt == 0 &&
            [502, 503, 504].contains(r.statusCode)) {
          await Future<void>.delayed(const Duration(milliseconds: 650));
          continue;
        }
        final parsed = tryDecode(r.bodyBytes);
        if (r.statusCode < 500) _pending.remove(signature);
        if (r.statusCode >= 200 && r.statusCode < 300 && parsed != null) {
          return parsed;
        }
        final detail = parsed?['detail'];
        final msg = detail is Map ? detail['detail'] : detail;
        final failure = ApiFailure(
          detail is Map ? detail['code']?.toString() ?? 'ACCESS' : 'HTTP',
          r.statusCode == 401
              ? 'Your session expired. Sign in again.'
              : r.statusCode == 404 && msg == 'Not Found'
              ? 'This server needs the mobile update. Please contact your administrator.'
              : msg is String && msg.length < 350 && r.statusCode <= 503
              ? msg
              : r.statusCode == 422
              ? 'Check the entered values and try again.'
              : 'SproutSync is unavailable. Please try again.',
          r.statusCode,
        );
        if (!guest &&
            route != 'session' &&
            (failure.status == 401 ||
                failure.status == 403 && failure.code != 'HTTP')) {
          onDenied?.call(failure);
        }
        throw failure;
      } on ApiFailure {
        rethrow;
      } catch (error) {
        // A pooled connection can close while the user reads a screen.
        // Only repeat a read, never an uncertain write or a long timeout.
        if (method == 'GET' && attempt == 0 && error is http.ClientException) {
          await Future<void>.delayed(const Duration(milliseconds: 250));
          continue;
        }
        throw ApiFailure(
          'NETWORK',
          method == 'GET'
              ? 'Cannot connect. Check your signal and retry.'
              : 'No confirmation received. Refresh before trying again.',
        );
      }
    }
  }

  /// Malformed responses never leak HTML into a staff view.
  static Json? tryDecode(List<int> bytes) {
    try {
      return jsonDecode(utf8.decode(bytes)) as Json;
    } catch (_) {
      return null;
    }
  }
}
