import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/app/field_app.dart';
import 'package:sproutsync_mobile/core/network/mobile_api_client.dart';
import 'package:sproutsync_mobile/core/theme/sprout_theme.dart';

void main() {
  late List<String> actions;
  late String state;
  late bool noDevice;
  setUp(() {
    actions = [];
    state = 'pending';
    noDevice = false;
  });
  Future<void> start(
    WidgetTester t, {
    double scale = 1,
    bool grower = true,
    double width = 360,
  }) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = Size(width, 740);
    addTearDown(t.view.resetDevicePixelRatio);
    addTearDown(t.view.resetPhysicalSize);
    final api = MobileApi(
      () => 'test',
      origin: 'https://test.invalid',
      timeZone: 'Asia/Manila',
      transport: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'POST') {
          actions.add(path.split('/').last);
          if (actions.last == 'startBatch') {
            final input = jsonDecode(req.body)['args'][0];
            expect(input['tray'], 2);
            expect(input['chamberId'], 1);
          }
          if (actions.last == 'claimEvaluation') state = 'in_progress';
          if (actions.last == 'requestEvaluation') {
            expect(jsonDecode(req.body)['args'], [
              1,
              null,
              'Collect before 10',
              'Pickup at the chamber',
            ]);
            state = 'pending';
          }
          if (actions.last == 'submitEvaluation') {
            final body = jsonDecode(req.body)['args'][1];
            expect(body['attested'], true);
            expect(body['criteria'].length, 4);
            state = 'completed';
          }
          if (actions.last == 'water-now') {
            return http.Response(
              jsonEncode({'detail': 'Offline or stale readings.'}),
              409,
            );
          }
          return http.Response('{"ok":true}', 200);
        }
        final batch = {
          'id': 1,
          'stage': 'ready',
          'status': 'active',
          'details': {'chamberId': '1', 'tray': 1, 'seedLot': 'TEST-12'},
          'code': 'B-101',
          'started_at': '2026-12-18T01:02:00Z',
        };
        final review = {
          'id': 'abc',
          'batchId': 1,
          'code': 'B-101',
          'grower': 'Sample farm',
          'status': state,
          'requestedAt': '2026-12-19T00:00:00Z',
          'rating': state == 'completed' ? 4 : null,
        };
        final response = {
          'chambers': [
            if (!noDevice)
              {
                'id': 1,
                'name': 'Test chamber',
                'serial_number': 'TEST-0123',
                'online': false,
                'latest': {'temperature_c': 25, 'water_level_percent': 0},
                'parts': {'Storage': null},
              },
          ],
          'new': 1,
          'checking': 0,
          'rated_30d': 0,
          'batch': batch,
          'batches': [batch],
          'evaluations': [if (state != 'unrequested') review],
          'allowed_actions': grower
              ? ['recordHarvest', 'addBatchNote', 'requestEvaluation']
              : [],
          'people': [
            {'id': 3, 'name': 'QA'},
          ],
          'alerts': [
            {
              'id': 1,
              'title': 'Sensor alert',
              'message': 'Check the sensor',
              'status': 'open',
              'device_id': 1,
            },
          ],
          'unread_count': 1,
          'items': [],
        };
        return http.Response(jsonEncode(response), 200);
      }),
    );
    await t.pumpWidget(
      MaterialApp(
        theme: fieldTheme(),
        home: MediaQuery(
          data: MediaQueryData(
            size: Size(width, 740),
            textScaler: TextScaler.linear(scale),
          ),
          child: Workspace(
            profile: {
              'id': 1,
              'role': grower ? 'operator' : 'evaluator',
              'display_name': 'Mary Santos',
              'config': {'water_now_enabled': true},
            },
            api: api,
            onExit: () {},
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, String title) async {
    final f = find.text(title).last;
    if (find.text(title).evaluate().isEmpty) {
      await t.scrollUntilVisible(
        find.text(title),
        230,
        scrollable: find.byType(Scrollable).first,
        maxScrolls: 15,
      );
    }
    await t.ensureVisible(f);
    await t.pumpAndSettle();
    await t.tap(f);
    await t.pumpAndSettle();
  }

  testWidgets('unassigned chambers show guidance while retaining old batches', (
    t,
  ) async {
    noDevice = true;
    await start(t);
    expect(find.textContaining('No chamber assigned'), findsOneWidget);
    await tap(t, 'Trays');
    expect(find.text('B-101'), findsOneWidget);
    expect(find.text('Start a batch'), findsNothing);
  });
  testWidgets('alerts can be acknowledged only by the grower', (t) async {
    await start(t);
    await tap(t, 'Machine');
    await tap(t, 'Sensor alert');
    await tap(t, "I'm on it");
    expect(actions, ['ackAlert']);
  });
  testWidgets('resolution needs a repair note before it is saved', (t) async {
    await start(t);
    await tap(t, 'Machine');
    await tap(t, 'Sensor alert');
    await tap(t, 'Already fixed? Say what you did');
    await tap(t, 'Save');
    expect(actions, isEmpty);
    await t.enterText(
      find.byType(TextFormField).last,
      'Replaced sensor and checked the reading',
    );
    await tap(t, 'Save');
    expect(actions, ['resolveAlert']);
  });
  testWidgets('request includes the confirmed batch and handoff', (t) async {
    state = 'unrequested';
    await start(t);
    await tap(t, 'Trays');
    await tap(t, 'B-101');
    await tap(t, 'Ask for a quality check');
    await t.enterText(find.byType(TextFormField).last, 'Collect before 10');
    await tap(t, 'Review request');
    expect(actions, isEmpty);
    await tap(t, 'Send request');
    expect(actions, ['requestEvaluation']);
  });
  testWidgets('start preserves explicit chamber ID and selected tray', (
    t,
  ) async {
    await start(t);
    await tap(t, 'Trays');
    await tap(t, 'Tray 2 · Empty');
    await t.enterText(find.byType(TextFormField).first, 'LOT-101');
    await t.enterText(find.byType(TextFormField).at(1), '1.2');
    await tap(t, 'Start batch');
    expect(actions, ['startBatch']);
  });
  testWidgets('offline water command never shows a successful cycle', (
    t,
  ) async {
    await start(t);
    await tap(t, 'Trays');
    await tap(t, 'Watering');
    await tap(t, 'Water now');
    await tap(t, 'Confirm supervised start');
    expect(actions, ['water-now']);
    expect(find.text('Offline or stale readings.'), findsOneWidget);
    expect(find.textContaining('Broker acknowledged'), findsNothing);
  });
  testWidgets('batch details and harvest enforce drained weight', (t) async {
    await start(t);
    await tap(t, 'Trays');
    await tap(t, 'B-101');
    await tap(t, 'Record harvest');
    await tap(t, 'Save harvest');
    expect(actions, isEmpty);
    await t.enterText(find.byType(TextFormField).first, '4.25');
    await tap(t, 'I weighed the drained sprouts.');
    await tap(t, 'Save harvest');
    expect(actions, ['recordHarvest']);
  });
  testWidgets('checker counters open the matching request filter', (t) async {
    await start(t, grower: false);
    await tap(t, 'Checking');
    expect(find.text('No matching requests.'), findsOneWidget);
    await tap(t, 'Home');
    await tap(t, 'Rated · 30 days');
    expect(find.text('No completed ratings yet.'), findsOneWidget);
    await tap(t, 'Home');
    await tap(t, 'All requests →');
    expect(find.text('B-101'), findsOneWidget);
  });
  testWidgets('conditions and shared batches have no operator actions', (
    t,
  ) async {
    await start(t, grower: false);
    await tap(t, 'Conditions');
    await tap(t, 'Sensor alert');
    expect(find.text("I'm on it"), findsNothing);
    await t.binding.handlePopRoute();
    await t.pumpAndSettle();
    await tap(t, 'Requests');
    await tap(t, 'Batches');
    await tap(t, 'B-101');
    expect(find.text('Record harvest'), findsNothing);
    expect(actions, isEmpty);
  });
  testWidgets('checker claims and publishes only a complete attested review', (
    t,
  ) async {
    await start(t, grower: false);
    await tap(t, 'B-101');
    await tap(t, 'Start the check');
    await tap(t, 'Start the check');
    await tap(t, 'Rate sample');
    expect(
      t
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Publish rating'),
          )
          .onPressed,
      isNull,
    );
    await t.tap(find.byIcon(Icons.spa_outlined).at(3));
    await t.pumpAndSettle();
    for (final label in [
      'Appearance & color',
      'Length & uniformity',
      'Freshness & odor',
      'Texture & crispness',
    ]) {
      final row = find.bySemanticsLabel('$label 4 of 5');
      await t.ensureVisible(row);
      await t.pumpAndSettle();
      await t.tap(row);
      await t.pumpAndSettle();
    }
    await t.enterText(
      find.byType(TextFormField).first,
      'Fresh and crisp, uniform in appearance.',
    );
    await tap(t, 'I looked at a real sample from this batch.');
    await tap(t, 'Publish rating');
    await tap(t, 'Publish');
    expect(actions, ['claimEvaluation', 'submitEvaluation']);
    expect(find.text('Published rating'), findsOneWidget);
  });
  for (final scale in [1.5, 2.0]) {
    for (final grower in [true, false]) {
      testWidgets(
        '${grower ? "grower" : "checker"} at scale $scale supports all four tabs',
        (t) async {
          await start(
            t,
            scale: scale,
            grower: grower,
            width: scale == 2 ? 320 : 360,
          );
          await tap(t, grower ? 'Trays' : 'Requests');
          await tap(t, grower ? 'Machine' : 'Conditions');
          await tap(t, 'Account');
          await t.drag(find.byType(ListView).first, const Offset(0, -650));
          await t.pumpAndSettle();
          await tap(t, 'Home');
          if (!grower) {
            await tap(t, 'B-101');
            await tap(t, 'Start the check');
            await tap(t, 'Start the check');
            await tap(t, 'Rate sample');
            await t.drag(find.byType(ListView).first, const Offset(0, -600));
            await t.pumpAndSettle();
          }
        },
      );
    }
  }
}
