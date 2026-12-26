import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/app/field_app.dart';
import 'package:sproutsync_mobile/core/network/mobile_api_client.dart';
import 'package:sproutsync_mobile/core/theme/sprout_theme.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  final listing = {
    'id': 'one',
    'store_name': 'Lina Farm',
    'city': 'Manila',
    'pickup': 'Central market',
    'hours': '6 am',
    'price_per_kg': 48,
    'min_order_kg': 2,
    'availability': 'available',
    'contact_phone': '09123456789',
    'rating_average': 4.5,
    'rating_count': 2,
  };
  late List<http.Request> requests;
  Future<void> open(WidgetTester t, {double scale = 1}) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(360, 740);
    addTearDown(t.view.resetDevicePixelRatio);
    addTearDown(t.view.resetPhysicalSize);
    requests = [];
    final api = MobileApi(
      () => null,
      origin: 'https://api.example',
      timeZone: 'Asia/Manila',
      transport: MockClient((r) async {
        requests.add(r);
        final body = r.url.path.endsWith('/report')
            ? {'report_code': 'SS-12345678'}
            : r.url.path.endsWith('/one')
            ? listing
            : {
                'items': [listing],
                'cities': ['Manila'],
                'total': 1,
                'has_more': false,
                'stats': {
                  'approved_count': 1,
                  'in_stock_count': 1,
                  'avg_rating': 4.5,
                },
              };
        return http.Response(jsonEncode(body), 200);
      }),
    );
    await t.pumpWidget(
      MaterialApp(
        theme: fieldTheme(),
        home: MediaQuery(
          data: MediaQueryData(
            size: const Size(360, 740),
            textScaler: TextScaler.linear(scale),
          ),
          child: BuyerDirectory(api: api, onExit: () {}),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, String label) async {
    if (find.text(label).evaluate().isEmpty) {
      await t.scrollUntilVisible(
        find.text(label),
        230,
        scrollable: find.byType(Scrollable).first,
      );
    }
    await t.ensureVisible(find.text(label).first);
    await t.pumpAndSettle();
    await t.tap(find.text(label).first);
    await t.pumpAndSettle();
  }

  testWidgets('guest favorites and filtered search stay public', (t) async {
    await open(t);
    await t.ensureVisible(find.byTooltip('Save grower'));
    await t.tap(find.byTooltip('Save grower'));
    await t.pumpAndSettle();
    expect(
      (await SharedPreferences.getInstance()).getStringList('savedStores'),
      ['one'],
    );
    await tap(t, 'Search');
    await t.enterText(find.byType(TextField).first, 'Lina');
    await t.pump(const Duration(milliseconds: 450));
    await t.pumpAndSettle();
    expect(requests.last.url.queryParameters['q'], 'Lina');
    await tap(t, 'Limited');
    expect(requests.last.url.queryParameters['availability'], 'limited');
    await tap(t, 'Saved');
    expect(find.text('Lina Farm'), findsOneWidget);
    await tap(t, 'Clear all');
    await t.tap(find.text('Clear all').last);
    await t.pumpAndSettle();
    expect(find.text('No saved growers yet'), findsOneWidget);
  });
  testWidgets('contact and confirmed private report produce a receipt', (
    t,
  ) async {
    await open(t);
    await tap(t, 'Lina Farm');
    await tap(t, 'Contact the grower');
    expect(find.text('Call'), findsOneWidget);
    await tap(t, 'Report this listing');
    await tap(t, 'Other');
    await t.enterText(
      find.byType(TextField).first,
      'The phone number no longer works.',
    );
    await tap(t, 'I confirm these details are accurate.');
    await tap(t, 'Submit report');
    await tap(t, 'Submit');
    expect(find.text('SS-12345678'), findsOneWidget);
    expect(requests.last.headers['Authorization'], isNull);
  });
  for (final scale in [1.5, 2.0]) {
    testWidgets('store and public detail reflow at scale $scale', (t) async {
      await open(t, scale: scale);
      await tap(t, 'Lina Farm');
      expect(find.text('Contact the grower'), findsOneWidget);
    });
  }
}
