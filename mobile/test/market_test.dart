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
      theme: fieldTheme(),
      home: WelcomeFlow(
          builder: (first) =>
              MobileAuth(initialStep: first ? 'welcome' : 'login')));

  testWidgets(
      'returning users can replay the new tour without resetting sign-in',
      (tester) async {
    SharedPreferences.setMockInitialValues({
      'welcomeSeen': true,
      'savedStores': ['one']
    });
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.tap(find.text('View tour'));
    await tester.pumpAndSettle();
    expect(find.text('1 · Find'), findsOneWidget);
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Browse growers as a guest'), findsOneWidget);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getStringList('savedStores'), ['one']);
    expect(prefs.getBool('welcomeSeen'), isTrue);
  });

  testWidgets('tour swipes forward and back without skipping the role choice',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.flingFrom(
        tester.getCenter(find.byType(Image).first), const Offset(-260, 0), 850);
    await tester.pumpAndSettle();
    expect(find.text('2 · Compare'), findsOneWidget);
    await tester.flingFrom(
        tester.getCenter(find.byType(Image).first), const Offset(260, 0), 850);
    await tester.pumpAndSettle();
    expect(find.text('1 · Find'), findsOneWidget);
  });

  testWidgets('three slides lead to buyer and staff choices on a narrow phone',
      (tester) async {
    tester.view.physicalSize = const Size(340, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    expect(find.text('Fresh sprouts from growers near you'), findsOneWidget);
    for (final title in ['Next', 'Next', 'Get started']) {
      await tester.ensureVisible(find.text(title));
      await tester.pumpAndSettle();
      await tester.tap(find.text(title));
      await tester.pumpAndSettle();
    }
    expect(find.text("I'm buying sprouts"), findsOneWidget);
    await tester.ensureVisible(find.text('I grow or check sprouts'));
    await tester.tap(find.text('I grow or check sprouts'));
    await tester.pumpAndSettle();
    expect(find.text('Which one are you?'), findsOneWidget);
    await tester.tap(find.text('Grower'));
    await tester.pumpAndSettle();
    expect(find.text('Signing in as a grower'), findsOneWidget);
    expect(find.text('Sign in'), findsOneWidget);
    await tester.tap(find.text('Change'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Quality checker'));
    await tester.pumpAndSettle();
    expect(find.text('Signing in as a quality checker'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Which one are you?'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Skip opens welcome once and a later launch opens sign-in',
      (tester) async {
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(find.text("I'm buying sprouts"), findsOneWidget);
    await tester.tap(find.text("I'm buying sprouts"));
    await tester.pumpAndSettle();
    expect(find.text('Guest browsing'), findsOneWidget);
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
    expect(find.text('Guest browsing'), findsOneWidget);
    expect(find.text('Saved'), findsOneWidget);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('Staff sign in'), findsOneWidget);
    await tester.tap(find.text('Leave guest browsing'));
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
    await tester.ensureVisible(find.byTooltip('Refresh growers'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Refresh growers'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byTooltip('Save grower'));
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
    await tester.tap(find.text('Clear filters'));
    await tester.pumpAndSettle();
    expect(find.text('Test Farm'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
      'saved growers beyond page one retry the failed page on a narrow phone',
      (tester) async {
    tester.view.physicalSize = const Size(375, 750);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    SharedPreferences.setMockInitialValues({
      'savedStores': ['store-100']
    });
    final offsets = <int>[];
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(),
        home: BuyerDirectory(
            onExit: () {},
            fetch: (offset) async {
              offsets.add(offset);
              if (offsets.length == 2) throw const FormatException();
              return List.generate(
                  offset == 0 ? 100 : 1,
                  (i) => {
                        'id': 'store-${offset + i}',
                        'store_name': 'Farm ${offset + i}',
                        'city': 'Manila',
                        'pickup': 'Gate',
                        'photo_key': 'harvest',
                        'availability': 'available',
                        'price_per_kg': 85,
                        'min_order_kg': 1
                      });
            })));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Saved'));
    await tester.pumpAndSettle();
    expect(find.text('Cannot load more growers'), findsOneWidget);
    expect(find.text('No saved growers yet'), findsNothing);
    await tester.tap(find.byTooltip('Refresh growers'));
    await tester.pumpAndSettle();
    expect(offsets, [0, 100, 100]);
    expect(find.text('Farm 100'), findsOneWidget);
    expect(find.text('Farm 0'), findsNothing);
    expect(find.text('Load more growers'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
      'guest filters combine search, stock and price without leaking into Saved',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
        theme: fieldTheme(),
        home: BuyerDirectory(
            onExit: () {},
            fetch: (_) async => [
                  for (final item in [
                    ('A', 'Manila', 'available', 90),
                    ('B', 'Pasig', 'sold_out', 60)
                  ])
                    {
                      'id': item.$1,
                      'store_name': 'Grower ${item.$1}',
                      'city': item.$2,
                      'pickup': 'Gate',
                      'photo_key': 'harvest',
                      'price_per_kg': item.$4,
                      'min_order_kg': 1,
                      'availability': item.$3
                    }
                ])));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Search'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Top rated'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lowest price').last);
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(find.text('Grower B')).dy,
        lessThan(tester.getTopLeft(find.text('Grower A')).dy));
    await tester.tap(find.byTooltip('Save grower').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Available').first);
    await tester.pumpAndSettle();
    expect(find.text('Grower B'), findsNothing);
    await tester.tap(find.text('Saved'));
    await tester.pumpAndSettle();
    expect(find.text('Grower B'), findsOneWidget);
    expect(find.text('Grower A'), findsNothing);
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
