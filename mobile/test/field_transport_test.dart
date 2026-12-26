import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/core/network/mobile_api_client.dart';
import 'package:sproutsync_mobile/features/scanner/label_scanner_screen.dart';

void main() {
  test(
    'an interrupted connection retries a read once and never replays a write',
    () async {
      var reads = 0;
      var writes = 0;
      final client = MobileApi(
        () => 'staff',
        origin: 'https://api.example',
        timeZone: 'Asia/Manila',
        transport: MockClient((request) async {
          if (request.method == 'GET') {
            if (++reads == 2) return http.Response('{}', 200);
          } else {
            writes++;
          }
          throw http.ClientException('Connection closed', request.url);
        }),
      );
      await client.send('stores', guest: true);
      expect(reads, 2);
      await expectLater(client.send('session'), throwsA(isA<ApiFailure>()));
      expect(reads, 4);
      await expectLater(
        client.send('actions/addBatchNote', method: 'POST', body: {}),
        throwsA(isA<ApiFailure>()),
      );
      expect(writes, 1);
      client.close();
    },
  );
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'secure, non-redirecting mobile routes, guest isolation and GET retries',
    () async {
      int count = 0;
      final client = MobileApi(
        () => 'token',
        origin: 'https://api.example',
        transport: MockClient((r) async {
          expect(r.url.path, '/api/v1/mobile/stores');
          expect(r.headers['Authorization'], isNull);
          expect(r.followRedirects, isFalse);
          expect(r.headers['X-App-Version'], appVersion);
          return http.Response('{}', ++count == 1 ? 502 : 200);
        }),
      );
      await client.send('stores', guest: true);
      expect(count, 2);
    },
  );
  test('cleartext, embedded users and paths are rejected', () async {
    for (final origin in [
      'http://test.invalid',
      'https://test.invalid/wrong',
      'https://user@test.invalid',
    ]) {
      final api = MobileApi(() => 'token', origin: origin);
      await expectLater(api.send('session'), throwsA(isA<ApiFailure>()));
    }
  });
  test(
    'uncertain writes preserve the same key, successful repeats use a new key',
    () async {
      final keys = <String>[];
      final api = MobileApi(
        () => 'staff',
        origin: 'https://api.example',
        transport: MockClient((r) async {
          expect(r.headers['Authorization'], 'Bearer staff');
          keys.add(r.headers['Idempotency-Key']!);
          return http.Response('{}', keys.length == 1 ? 503 : 200);
        }),
      );
      Future<Json> submit() => api.send(
        'actions/addBatchNote',
        method: 'POST',
        body: {
          'args': [1, 'abc'],
        },
      );
      await expectLater(submit(), throwsA(isA<ApiFailure>()));
      expect(keys.length, 1);
      await submit();
      await submit();
      expect(keys.first, keys[1]);
      expect(keys.last, isNot(keys.first));
    },
  );
  test('handle structured denials without exposing a bearer token', () async {
    final api = MobileApi(
      () => 'staff',
      origin: 'https://api.example',
      transport: MockClient(
        (r) async => http.Response(
          jsonEncode({
            'detail': {'code': 'ACCOUNT_NOT_FOUND', 'detail': 'Unknown'},
          }),
          403,
        ),
      ),
    );
    await expectLater(
      api.send('session'),
      throwsA(
        isA<ApiFailure>().having((e) => e.code, 'code', 'ACCOUNT_NOT_FOUND'),
      ),
    );
  });
  test('only supported scanner schemes can select records', () {
    expect(labelIdentity('https://example.org/batch/1'), isEmpty);
    expect(labelIdentity('sproutsync://batch/B-101'), 'B-101');
    expect(labelIdentity('  LAB-01 '), 'LAB-01');
  });
}
