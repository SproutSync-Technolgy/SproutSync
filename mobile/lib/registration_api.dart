import 'dart:convert';
import 'package:http/http.dart' as http;
import 'transport.dart' if (dart.library.io) 'native_transport.dart';
import 'workflow_api.dart';

/// Challenge returned by the server for one pending application.
class RegistrationChallenge {
  /// Keep the challenge in memory until completion or cancellation.
  const RegistrationChallenge(this.token, this.channel, this.target,
      this.retryAfter, this.expiresIn, this.sent);

  /// Short-lived authorization, delivery channel and masked destination.
  final String token, channel, target;

  /// Server-defined resend and validity intervals in seconds.
  final int retryAfter, expiresIn;

  /// Whether the provider accepted a new message.
  final bool sent;

  /// Growers receive a text message.
  bool get sms => channel == 'sms';
}

/// Safe guidance for a failed registration operation.
class RegistrationFailure implements Exception {
  /// Optional server delay and indication that a new challenge is needed.
  const RegistrationFailure(this.message,
      {this.retryAfter = 0, this.expired = false});

  /// User-facing explanation without submitted data or service diagnostics.
  final String message;

  /// Seconds until another attempt is allowed.
  final int retryAfter;

  /// A registration session that can no longer authorize requests.
  final bool expired;
}

/// Only this short-lived challenge may authorize a signup. Never send a staff
/// bearer token or follow a redirect with a password, OTP or registration token.
class RegistrationApi {
  /// Uses the same deployment and TLS policy as the field workflows.
  RegistrationApi({String origin = apiOrigin, http.Client? transport})
      : _origin = Uri.tryParse(origin),
        _client = transport ?? workflowTransport(origin);

  final Uri? _origin;
  final http.Client _client;

  /// Release the transport when the user leaves registration.
  void close() => _client.close();

  /// Unrecognized responses never advance the form.
  static const invalid = RegistrationFailure(
      'The server did not confirm this step. Please try again.');

  Future<Map<String, dynamic>> _post(
      String path, Map<String, String> body) async {
    final origin = _origin;
    if (origin == null ||
        origin.scheme != 'https' ||
        origin.host.isEmpty ||
        origin.userInfo.isNotEmpty ||
        origin.hasQuery ||
        origin.hasFragment ||
        !['', '/'].contains(origin.path)) {
      throw const RegistrationFailure(
          'Registration is unavailable in this build. Install the latest app.');
    }
    final request = http.Request('POST', origin.resolve('/api/v1/auth/$path'))
      ..followRedirects = false
      ..headers.addAll({
        'Accept': 'application/json',
        'Content-Type': 'application/json; charset=utf-8'
      })
      ..body = jsonEncode(body);
    try {
      final result = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60));
      final status = result.statusCode;
      if (status == 401) {
        throw const RegistrationFailure(
            'Your verification session ended. Sign in if already verified, or start again.',
            expired: true);
      }
      if (status == 429) {
        final retry = int.tryParse(result.headers['retry-after'] ?? '');
        throw RegistrationFailure(
            'Too many attempts. Please wait before trying again.',
            retryAfter: retry != null && retry > 0 ? retry : 60);
      }
      if (status >= 500) {
        throw const RegistrationFailure(
            'The verification service is unavailable. Try again later.');
      }
      final data = jsonDecode(utf8.decode(result.bodyBytes));
      if (data is! Map<String, dynamic>) throw const FormatException();
      if (status == 409) {
        final serial =
            data['detail'].toString().toLowerCase().contains('serial');
        throw RegistrationFailure(serial
            ? 'That controller already belongs to a grower. Check the serial or contact support.'
            : 'This account already exists. Sign in or reset your password.');
      }
      if (status == 400 || status == 422) {
        final detail = data['detail'];
        if (detail is String &&
            RegExp(r'^Invalid verification code\. \d+ attempts? remaining\.$')
                .hasMatch(detail)) {
          throw RegistrationFailure(detail);
        }
        throw RegistrationFailure(path.endsWith('confirm')
            ? 'Check the six digits or request a new code if yours has expired.'
            : 'Check your contact details and role credentials, then try again.');
      }
      if (status < 200 || status >= 300) throw invalid;
      return data;
    } on RegistrationFailure {
      rethrow;
    } catch (_) {
      throw const RegistrationFailure(
          'No confirmation received. Check your connection before trying again.');
    }
  }

  /// Create the pending identity and its role-specific challenge.
  Future<RegistrationChallenge> register(Map<String, String> details) async {
    final role = details['requested_role'];
    if (!const ['operator', 'evaluator'].contains(role)) {
      throw const RegistrationFailure('Choose Grower or Quality checker.');
    }
    final data = await _post('register', details);
    final token = data['registration_token'];
    if (token is! String ||
        token.isEmpty ||
        data['status'] != 'pending_verification') {
      throw invalid;
    }
    return _challenge(data, token, role == 'operator' ? 'sms' : 'email',
        data['otp_sent'] == true);
  }

  RegistrationChallenge _challenge(
      Map<String, dynamic> data, String token, String channel, bool sent) {
    final target = data['masked_target'];
    if (target is! String ||
        target.isEmpty ||
        data['verification_channel'] != channel) {
      throw invalid;
    }
    return RegistrationChallenge(
        token,
        channel,
        target,
        data['retry_after_seconds'] is int ? data['retry_after_seconds'] : 60,
        data['expires_in_seconds'] is int ? data['expires_in_seconds'] : 600,
        sent);
  }

  String _route(RegistrationChallenge c, String action) {
    if (!const ['sms', 'email'].contains(c.channel)) throw invalid;
    return 'verify/${c.channel}/$action';
  }

  /// A null result means verification was already completed.
  Future<RegistrationChallenge?> resend(RegistrationChallenge c) async {
    final data =
        await _post(_route(c, 'send'), {'registration_token': c.token});
    if (data['verification_channel'] != c.channel) throw invalid;
    if (data['status'] == 'already_verified') return null;
    if (!['cooldown_active', 'sent'].contains(data['status'])) throw invalid;
    return _challenge(data, c.token, c.channel, data['status'] == 'sent');
  }

  /// Require confirmation of the expected contact method before sign-in.
  Future<void> confirm(RegistrationChallenge c, String code) async {
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      throw const RegistrationFailure('Enter the six-digit code.');
    }
    final data = await _post(
        _route(c, 'confirm'), {'registration_token': c.token, 'code': code});
    if (!['verified', 'already_verified'].contains(data['status']) ||
        data['verification_channel'] != c.channel ||
        data['can_sign_in'] != true ||
        data[c.sms ? 'phone_verified' : 'email_verified'] != true) {
      throw invalid;
    }
  }
}
