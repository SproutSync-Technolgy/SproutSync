import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/field_widgets.dart';
import 'package:sproutsync_mobile/main.dart' show MobileAuth;
import 'package:sproutsync_mobile/registration.dart';
import 'package:sproutsync_mobile/registration_api.dart';

const base = 'https://staff.example.test';
const reg = '/api/v1/auth/register';

http.Response reply(Map<String, dynamic> data, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(data)), status,
        headers: {'content-type': 'application/json; charset=utf-8'});

void main() {
  test('refuses non-HTTPS, embedded credentials, paths and admin applications',
      () async {
    var sent = false;
    final transport = MockClient((r) async {
      sent = true;
      return reply({});
    });
    for (final origin in [
      'http://example.org',
      'https://staff.example.test/auth',
      'https://user@staff.example.test',
      ''
    ]) {
      await expectLater(
          RegistrationApi(origin: origin, transport: transport)
              .register({'requested_role': 'operator'}),
          throwsA(isA<RegistrationFailure>()));
    }
    await expectLater(
        RegistrationApi(origin: base, transport: transport)
            .register({'requested_role': 'admin'}),
        throwsA(isA<RegistrationFailure>()));
    expect(sent, false);
  });

  test(
      'rejects a mismatched channel, unconfirmed results, expired or limited requests',
      () async {
    final responses = [
      reply({
        'status': 'pending_verification',
        'registration_token': 't',
        'masked_target': 'masked',
        'verification_channel': 'email',
        'otp_sent': true
      }, 201),
      reply({
        'status': 'verified',
        'verification_channel': 'sms',
        'can_sign_in': true,
        'phone_verified': false
      }),
      reply({'detail': 'token expired'}, 401),
      http.Response('', 429, headers: {'retry-after': '900'}),
      reply({'detail': 'private server diagnostics'}, 503)
    ];
    final api = RegistrationApi(
        origin: base,
        transport: MockClient((r) async => responses.removeAt(0)));
    const challenge =
        RegistrationChallenge('token', 'sms', 'masked', 60, 600, true);
    await expectLater(api.register({'requested_role': 'operator'}),
        throwsA(isA<RegistrationFailure>()));
    await expectLater(
        api.confirm(challenge, '123456'), throwsA(isA<RegistrationFailure>()));
    await expectLater(
        api.confirm(challenge, '123456'),
        throwsA(isA<RegistrationFailure>()
            .having((e) => e.expired, 'expired', true)));
    await expectLater(
        api.resend(challenge),
        throwsA(isA<RegistrationFailure>()
            .having((e) => e.retryAfter, 'wait', 900)));
    await expectLater(
        api.resend(challenge),
        throwsA(isA<RegistrationFailure>().having(
            (e) => e.message, 'safe', isNot(contains('private server')))));
    api.close();
  });

  Future<void> tap(WidgetTester tester, String label) async {
    final f = find.text(label).first;
    await tester.ensureVisible(f);
    await tester.pumpAndSettle();
    await tester.tap(f);
    await tester.pumpAndSettle();
  }

  testWidgets(
      'registration is reachable from the role sign-in screen and returns safely',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(), home: const MobileAuth(initialStep: 'roles')));
    await tap(tester, 'Grower');
    await tap(tester, 'Create an account');
    expect(find.text('Create account'), findsOneWidget);
    await tap(tester, 'Already registered? Sign in');
    expect(find.text('Signing in as a grower'), findsOneWidget);
  });

  for (final role in ['operator', 'evaluator']) {
    final grower = role == 'operator';
    final channel = grower ? 'sms' : 'email';
    final route = '/api/v1/auth/verify/$channel';
    testWidgets(
        '$role registers, corrects role proof, resends and verifies on a narrow phone',
        (tester) async {
      tester.view.physicalSize = const Size(340, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final calls = <String>[];
      final payloads = <Map<String, dynamic>>[];
      final requests = <http.Request>[];
      final pending = Completer<http.Response>();
      final api = RegistrationApi(
          origin: base,
          transport: MockClient((req) async {
            calls.add(req.url.path);
            requests.add(req);
            final data = jsonDecode(req.body) as Map<String, dynamic>;
            payloads.add(data);
            if (req.url.path == reg) return pending.future;
            if (req.url.path == '$route/send') {
              return reply({
                'status': 'sent',
                'masked_target': 'masked',
                'verification_channel': channel,
                'retry_after_seconds': 60,
                'expires_in_seconds': 600
              });
            }
            if (data['code'] == '123456') {
              return reply({
                'detail': 'Invalid verification code. 4 attempts remaining.'
              }, 400);
            }
            return reply({
              'status': 'verified',
              'verification_channel': channel,
              'can_sign_in': true,
              grower ? 'phone_verified' : 'email_verified': true
            });
          }));
      addTearDown(api.close);
      String? account;
      await tester.pumpWidget(MaterialApp(
          theme: fieldTheme(),
          home: StaffRegistration(
              service: api, onExit: (email, _) => account = email)));
      Future<void> fill(String key, String value) async {
        final f = find.byKey(ValueKey(key));
        await tester.ensureVisible(f);
        await tester.enterText(f, value);
        await tester.pumpAndSettle();
      }

      await tap(tester, grower ? 'Grower' : 'Quality checker');
      await fill('full_name', 'Sample Person');
      await fill('email', 'Someone@Example.test');
      await fill('password', 'Example1234');
      await tap(tester, 'Continue');
      expect(
          find.text('Type your password again to confirm it.'), findsOneWidget);
      expect(calls, isEmpty);
      await fill('repeat', 'Example1234');
      await tap(tester, 'Continue');
      expect(
          find.text(grower ? 'Your farm' : 'Your institution'), findsOneWidget);
      await fill('organization', 'Example');
      await fill('role_proof', 'bad');
      await fill('phone', '0917 123 4567');
      await fill('province', 'NCR');
      await fill('city', 'Manila');
      await tap(tester, 'Review details');
      expect(calls, isEmpty);
      await fill('role_proof', grower ? 'esp32-ss-2026-024' : 'QA-1234');
      await tap(tester, 'Review details');
      expect(find.text('Review your details'), findsOneWidget);
      expect(find.text('Example1234'), findsNothing);
      final send = find.text(grower ? 'Send SMS code' : 'Send email code');
      await tester.ensureVisible(send);
      await tester.pumpAndSettle();
      await tester.tap(send);
      await tester.pump();
      expect(tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
          isNull);
      expect(calls, [reg]);
      pending.complete(reply({
        'status': 'pending_verification',
        'otp_sent': true,
        'registration_token': 'challenge',
        'verification_channel': channel,
        'masked_target': 'masked',
        'expires_in_seconds': 600,
        'retry_after_seconds': 2
      }, 201));
      await tester.pumpAndSettle();
      expect(find.text(grower ? 'Check your phone' : 'Check your email'),
          findsOneWidget);
      expect(find.textContaining('masked'), findsOneWidget);
      expect(payloads.first, {
        'requested_role': role,
        'full_name': 'Sample Person',
        'email': 'someone@example.test',
        'password': 'Example1234',
        'city': 'Manila',
        'province': 'NCR',
        'phone': '0917 123 4567',
        'organization': 'Example',
        'role_proof': grower ? 'ESP32-SS-2026-024' : 'QA-1234'
      });
      await tester.pump(const Duration(seconds: 3));
      await tap(tester, 'Resend code');
      await fill('code', '123');
      await tap(tester, 'Verify code');
      expect(find.text('Enter all six digits of the verification code.'),
          findsOneWidget);
      expect(calls, [reg, '$route/send']);
      await fill('code', '123456');
      await tap(tester, 'Verify code');
      expect(find.textContaining('4 attempts remaining'), findsOneWidget);
      await fill('code', '654321');
      await tap(tester, 'Verify code');
      expect(find.text('Under review'), findsOneWidget);
      expect(calls, [reg, '$route/send', '$route/confirm', '$route/confirm']);
      for (final req in requests) {
        expect(req.followRedirects, false);
        expect(req.headers.containsKey('authorization'), false);
        expect(req.url.origin, base);
      }
      expect(payloads[1], {'registration_token': 'challenge'});
      expect(
          payloads.last, {'registration_token': 'challenge', 'code': '654321'});
      await tap(tester, 'Back to sign in');
      expect(account, 'Someone@Example.test');
      expect(tester.takeException(), isNull);
    });
  }
}
