import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/market.dart';
import 'package:sproutsync_mobile/field_widgets.dart';
import 'package:sproutsync_mobile/workflow_api.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets('tour, role choice and staff entry work on a narrow screen',
      (tester) async {
    tester.view.physicalSize = const Size(340, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    bool signed = false;
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(), home: WelcomeFlow(onStaff: () => signed = true)));
    await tester.pumpAndSettle();
    for (final title in ['Next', 'Next', 'Get started']) {
      await tester.ensureVisible(find.text(title));
      await tester.pumpAndSettle();
      await tester.tap(find.text(title));
      await tester.pumpAndSettle();
    }
    expect(find.text("I'm buying sprouts"), findsOneWidget);
    await tester.ensureVisible(find.text('I grow or check sprouts'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('I grow or check sprouts'));
    expect(signed, isTrue);
    expect(tester.takeException(), isNull);
  });
  testWidgets('directory handles retry, saving, city filtering and pickup',
      (tester) async {
    var reads = 0;
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(),
        home: BuyerDirectory(
            onExit: () {},
            onStaff: () {},
            fetch: (offset) async {
              if (reads++ == 0) throw const FormatException();
              return [
                {
                  'id': 'store-one',
                  'store_name': 'Test Farm',
                  'city': 'Manila',
                  'pickup': 'Farm gate',
                  'photo_key': 'harvest',
                  'availability': 'available',
                  'price_per_kg': 80,
                  'min_order_kg': 1,
                  'contact_phone': '09123456789'
                }
              ];
            })));
    await tester.pumpAndSettle();
    expect(find.text('Cannot refresh growers'), findsOneWidget);
    await tester.tap(find.byTooltip('Refresh growers'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Save grower'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Saved'));
    await tester.pumpAndSettle();
    expect(find.text('Test Farm'), findsOneWidget);
    await tester.tap(find.text('Test Farm'));
    await tester.pumpAndSettle();
    expect(find.text('Farm gate, Manila'), findsOneWidget);
    expect(find.text('Message 09123456789'), findsOneWidget);
    Navigator.of(tester.element(find.text('Farm gate, Manila'))).pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Search'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Baguio');
    await tester.pumpAndSettle();
    expect(find.text('No growers found'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  test(
      'only configured HTTPS receives a session and writes never follow redirects',
      () async {
    var sends = 0;
    final transport = MockClient((request) async {
      sends++;
      expect(request.followRedirects, isFalse);
      if (request.url.path.endsWith('public-report')) {
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response('{"ok":true}', 201);
      }
      expect(request.headers['Authorization'], 'Bearer test-token');
      expect(jsonDecode(request.body)['args'], [42]);
      return http.Response('{"detail":"Review the current stage."}', 409);
    });
    for (final origin in [
      'http://example.invalid',
      'https://user@example.invalid',
      'https://example.invalid/bad',
      ''
    ]) {
      final api = WorkflowApi(() => throw StateError('Token accessed'),
          origin: origin, transport: transport);
      await expectLater(
          api.act('markReady', [42]), throwsA(isA<WorkflowFailure>()));
    }
    expect(sends, 0);
    final api = WorkflowApi(() => 'test-token',
        origin: 'https://example.invalid', transport: transport);
    await expectLater(
        api.act('markReady', [42]),
        throwsA(isA<WorkflowFailure>()
            .having((e) => e.message, 'message', 'Review the current stage.')));
    await api.report('one', 'Contact issue', 'Incorrect public details');
    expect(sends, 2);
    api.close();
  });
}
