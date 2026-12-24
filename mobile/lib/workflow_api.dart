import 'dart:async';
import 'dart:convert';
import 'transport.dart' if (dart.library.io) 'native_transport.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// The application server is pinned when building the app. It is never chosen
/// by a login callback, a QR code, a directory listing or a redirect.
const apiOrigin = String.fromEnvironment('SPROUTSYNC_API_URL');

/// A recoverable message safe to show beside a form.
class WorkflowFailure implements Exception {
  /// Creates an error with no raw transport diagnostics.
  const WorkflowFailure(this.message);

  /// Explanation for the user.
  final String message;
}

/// Native encrypted storage, scoped to the Supabase project.
class SecureSessionStore extends LocalStorage {
  /// Uses the project-specific session key for one-time migration.
  SecureSessionStore(String url)
      : _key = 'sb-${Uri.parse(url).host.split(".").first}-auth-token';
  final String _key;
  static const _storage = FlutterSecureStorage();

  Future<void>? _initializing;
  String? _current;

  @override
  Future<void> initialize() => _initializing ??= _restore();

  Future<void> _restore() async {
    // Android may delay a key-store read during first unlock. A timed-out
    // read must not remove the legacy session while another attempt starts.
    _current =
        await _storage.read(key: _key).timeout(const Duration(seconds: 4));
    final prefs = await SharedPreferences.getInstance()
        .timeout(const Duration(seconds: 2));
    final old = prefs.getString(_key);
    if (old != null) {
      if (_current == null) await persistSession(old);
      await prefs.remove(_key);
    }
  }

  @override
  Future<String?> accessToken() async => _current;
  @override
  Future<bool> hasAccessToken() async => _current?.isNotEmpty == true;
  @override
  Future<void> removePersistedSession() async {
    _current = null;
    await _storage.delete(key: _key);
  }

  @override
  Future<void> persistSession(String value) async {
    await _storage.write(key: _key, value: value);
    _current = value;
  }
}

/// HTTPS-only client for the same reviewed transitions used by the dashboard.
class WorkflowApi {
  /// Pass a token provider so a refreshed token is used for every request.
  WorkflowApi(this._token, {String origin = apiOrigin, http.Client? transport})
      : _origin = Uri.tryParse(origin),
        _transport = transport ?? workflowTransport(origin);
  final String? Function() _token;
  final Uri? _origin;
  final http.Client _transport;

  /// Whether this installation has a trusted backend configured.
  bool get configured =>
      _origin != null &&
      _origin.scheme == 'https' &&
      _origin.host.isNotEmpty &&
      _origin.userInfo.isEmpty &&
      !_origin.hasQuery &&
      !_origin.hasFragment &&
      ['', '/'].contains(_origin.path);

  Future<Map<String, dynamic>> _send(String route,
      {Map<String, dynamic>? body, bool anonymous = false}) async {
    if (!configured) {
      throw const WorkflowFailure(
          'The workspace server is not configured for this build. Use the web workspace for this action.');
    }
    final token = anonymous ? null : _token();
    if (!anonymous && (token == null || token.isEmpty)) {
      throw const WorkflowFailure('Sign in again to continue.');
    }
    final request = http.Request(body == null ? 'GET' : 'POST',
        _origin!.resolve('/api/v1/workflow/$route'))
      ..followRedirects = false;
    request.headers['Accept'] = 'application/json';
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    if (body != null) {
      request.headers['Content-Type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    try {
      final response = await _transport
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 15));
      if (response.statusCode == 401) {
        throw const WorkflowFailure('Your session expired. Sign in again.');
      }
      final json = jsonDecode(utf8.decode(response.bodyBytes));
      if (json is! Map<String, dynamic>) throw const FormatException();
      if (response.statusCode < 200 ||
          response.statusCode >= 300 ||
          (body != null && json['ok'] != true)) {
        final detail = json['detail'];
        throw WorkflowFailure(response.statusCode < 500 &&
                detail is String &&
                detail.length <= 300
            ? detail
            : 'Unable to complete this request. Check your details and try again.');
      }
      return json;
    } on WorkflowFailure {
      rethrow;
    } catch (_) {
      throw WorkflowFailure(body == null
          ? 'Cannot refresh the workspace. Check your connection.'
          : 'No confirmation received. Refresh before retrying.');
    }
  }

  /// Fetch all pages in order without publishing partial results.
  Future<Map<String, List<Map<String, dynamic>>>> load() async {
    final result = <String, List<Map<String, dynamic>>>{};
    final seen = <String>{};
    var route = 'state';
    while (true) {
      final page = await _send(route);
      for (final key in [
        'batchDetails',
        'evaluations',
        'notices',
        'applications',
        'tickets',
        'maintenance',
        'profiles'
      ]) {
        if (key == 'notices' && route != 'state') continue;
        final rows = page[key];
        if (rows is! List) {
          throw const WorkflowFailure(
              'The server returned an incomplete workspace.');
        }
        (result[key] ??= []).addAll(rows.cast<Map<String, dynamic>>());
      }
      if (route == 'state' && page['people'] is List) {
        result['people'] =
            (page['people'] as List).cast<Map<String, dynamic>>();
      }
      final cursor = page['nextCursor'];
      if (cursor == null) break;
      if (cursor is! String || !seen.add(cursor)) {
        throw const WorkflowFailure('Could not load older records.');
      }
      route = 'state?before=${Uri.encodeQueryComponent(cursor)}';
    }
    return result;
  }

  /// A mutation is sent exactly once. The operator decides whether to retry.
  Future<void> act(String name, List<dynamic> args) async {
    if (!RegExp(r'^[a-zA-Z]+$').hasMatch(name)) {
      throw ArgumentError('Unknown action');
    }
    await _send('actions/$name', body: {'args': args});
  }

  /// Anonymous reporting never forwards a staff token.
  Future<void> report(String id, String reason, String details) async {
    await _send('public-report', anonymous: true, body: {
      'source': 'mobile',
      'storeId': id,
      'reason': reason,
      'details': details
    });
  }

  /// Releases any open sockets.
  void close() => _transport.close();
}
