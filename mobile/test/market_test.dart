import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/market.dart';
import 'package:sproutsync_mobile/main.dart' show MobileAuth;
import 'package:sproutsync_mobile/field_widgets.dart';
import 'package:sproutsync_mobile/workflow_api.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  Widget entry() => MaterialApp(
      theme: fieldTheme(), home: const WelcomeFlow(child: MobileAuth()));

  testWidgets('tour leads to one sign-in and guest option on a narrow phone',
      (tester) async {
    tester.view.physicalSize = const Size(340, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    for (final title in ['Next', 'Get started']) {
      await tester.ensureVisible(find.text(title));
      await tester.pumpAndSettle();
      await tester.tap(find.text(title));
      await tester.pumpAndSettle();
    }
    expect(find.text('Sign in'), findsOneWidget);
    expect(find.text('Browse growers as a guest'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Skip and the next launch open sign-in without a role prompt',
      (tester) async {
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(entry());
    expect(find.text('Next'), findsNothing);
    await tester.pumpAndSettle();
    expect(find.text('Skip'), findsNothing);
    expect(find.text('Email address'), findsOneWidget);
    expect(find.text('Browse growers as a guest'), findsOneWidget);
  });

  testWidgets(
      'a launch interrupted during the introduction still counts as a visit',
      (tester) async {
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    expect(find.text('Skip'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Next'), findsNothing);
  });
  testWidgets(
      'a returning buyer can browse and return to sign-in without an account',
      (tester) async {
    SharedPreferences.setMockInitialValues({'welcomeSeen': true});
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    expect(find.text('Skip'), findsNothing);
    await tester.tap(find.text('Browse growers as a guest'));
    await tester.pumpAndSettle();
    expect(find.text('Find a grower'), findsOneWidget);
    expect(find.text('Saved'), findsOneWidget);
    expect(find.text('Account'), findsNothing);
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Next'), findsNothing);
  });
  testWidgets('directory handles retry, saving, city filtering and pickup',
      (tester) async {
    var reads = 0;
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(),
        home: BuyerDirectory(
            onExit: () {},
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
    await tester.tap(find.text('Growers'));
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
