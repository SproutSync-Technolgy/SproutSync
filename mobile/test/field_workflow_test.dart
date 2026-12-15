import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sproutsync_mobile/field_data.dart';
import 'package:sproutsync_mobile/field_widgets.dart';
import 'package:sproutsync_mobile/screens.dart';

class _MemoryFieldSource implements FieldDataSource {
  final events = StreamController<void>.broadcast();
  final Map<String, List<FieldRecord>> records = {
    for (final table in fieldTables) table: [],
    'devices': [
      {
        'id': 7,
        'name': 'Growing chamber',
        'serial_number': 'SS-007',
        'status': 'online',
        'last_seen_at': DateTime.now().toUtc().toIso8601String()
      }
    ],
    'telemetry_readings': [
      {
        'id': 2,
        'device_id': 7,
        'temperature_c': 25.4,
        'humidity_percent': 68.2,
        'recorded_at': DateTime.now().toUtc().toIso8601String()
      }
    ],
    'batches': [
      {
        'id': 11,
        'owner_id': 20,
        'code': 'MB-011',
        'seed_type': 'Mung bean',
        'stage': 'growing',
        'status': 'active',
        'started_at': '2026-11-01T08:00:00Z',
        'target_harvest_at': '2026-11-12T08:00:00Z',
        'notes': 'Inspect before harvest',
        'is_demo': false
      },
      {
        'id': 12,
        'owner_id': 20,
        'code': 'MB-012',
        'seed_type': 'Soybean',
        'stage': 'harvested',
        'status': 'archived'
      },
    ],
    'workflow_evaluations': [
      {
        'id': 'review-one',
        'batchId': '11',
        'status': 'in_progress',
        'evaluatorId': '20',
        'notes': 'Review the sample'
      }
    ],
    'alerts': [
      {
        'id': 4,
        'title': 'Inspect tank level',
        'severity': 'critical',
        'status': 'active',
        'message': 'Check water supply.',
        'recommended_action': 'Inspect the chamber.',
        'batch_id': 11,
        'created_at': '2026-11-10T08:00:00Z'
      }
    ],
  };
  int loads = 0;
  bool failWrite = false, failLoad = false;
  Completer<void>? gate;
  FieldRecord? saved;
  String? savedTable;
  FieldRecord preferences = {'alerts_enabled': true, 'harvest_enabled': true};
  @override
  Stream<void> get changes => events.stream;
  @override
  Future<FieldSnapshot> load(int userId) async {
    loads++;
    await gate?.future;
    if (failLoad) throw StateError('Offline');
    return FieldSnapshot(Map.from(records), preferences: preferences);
  }

  @override
  Future<List<FieldRecord>> search(String query) async {
    if (failLoad) throw StateError('Offline');
    final kinds = {'batches': 'batch', 'devices': 'device', 'alerts': 'alert'};
    return [
      for (final entry in kinds.entries)
        for (final row in records[entry.key]!)
          if (row.values.join(' ').toLowerCase().contains(query.toLowerCase()))
            {
              'kind': entry.value,
              'record_id': row['id'],
              'title': row['code'] ?? row['name'] ?? row['title'],
              'subtitle':
                  row['notes'] ?? row['serial_number'] ?? row['message'],
              'payload': Map<String, dynamic>.from(row)
            }
    ];
  }

  @override
  bool get workflowEnabled => true;
  @override
  Future<void> act(String name, List<dynamic> args) async {
    if (failWrite) throw StateError('Denied');
    savedTable = name;
    saved = {'args': args};
    if (name == 'ackAlert') {
      records['alerts']!.single['status'] = 'acknowledged';
    }
  }

  @override
  Future<FieldRecord> savePreferences(FieldRecord values) async {
    if (failWrite) throw StateError('Denied');
    preferences = values;
    return values;
  }

  @override
  Future<void> dispose() => events.close();
}

const _capture = bool.fromEnvironment('CAPTURE_MOBILE');
final _boundary = GlobalKey();

Future<void> _launch(WidgetTester tester, _MemoryFieldSource source,
    {String role = 'operator', double width = 390, double scale = 1}) async {
  tester.view.physicalSize = Size(width, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(RepaintBoundary(
      key: _boundary,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: fieldTheme(),
        builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: TextScaler.linear(scale)),
            child: child!),
        home: MobileWorkspace(profile: {
          'id': 20,
          'role': role,
          'first_name': 'PAT',
          'display_name': 'Pat Green',
          'email': 'pat@example.invalid'
        }, onProfile: (_) {}, dataSource: source),
      )));
  await tester.pump();
}

Future<void> _screenshot(WidgetTester tester, String name) async {
  if (!_capture) return;
  await tester.pumpAndSettle();
  await tester.runAsync(() async {
    final image = await (_boundary.currentContext!.findRenderObject()
            as RenderRepaintBoundary)
        .toImage(pixelRatio: 2);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    final file = File('../.tools/mobile-review/$name.png');
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes!.buffer.asUint8List());
    image.dispose();
  });
}

void main() {
  WidgetController.hitTestWarningShouldBeFatal = true;
  setUpAll(() async {
    for (final name in ['Figtree-500', 'Fraunces-600', 'JetBrainsMono-400']) {
      final font = FontLoader(name.split('-').first)
        ..addFont(File('assets/$name.ttf')
            .readAsBytes()
            .then((b) => ByteData.sublistView(b)));
      await font.load();
    }
    final root = Platform.environment['FLUTTER_ROOT'] ?? '../.tools/flutter';
    for (final font in {
      'Roboto': 'roboto-regular.ttf',
      'MaterialIcons': 'materialicons-regular.otf'
    }.entries) {
      final file =
          File('$root/bin/cache/artifacts/material_fonts/${font.value}');
      if (!file.existsSync()) continue;
      final loader = FontLoader(font.key)
        ..addFont(
            file.readAsBytes().then((bytes) => ByteData.sublistView(bytes)));
      await loader.load();
    }
  });
  test('reading age and scanner identities reject unsafe or invalid provenance',
      () {
    final now = DateTime.utc(2026, 11, 10, 10);
    expect(isRecent('2026-11-10T09:59:00Z', now), isTrue);
    expect(isRecent('2026-11-10T09:40:00Z', now), isFalse);
    expect(isRecent('2026-11-10T11:00:00Z', now), isFalse);
    expect(readingAge(null, now), 'Time unavailable');
    expect(labelIdentity(' sproutsync://batch/MB-011 '), 'MB-011');
    expect(labelIdentity('https://attacker.invalid/MB-011'), isEmpty);
    expect(labelIdentity('SS-007'), 'SS-007');
  });

  test('semantic foreground colors retain readable contrast on field surfaces',
      () {
    for (final foreground in [
      FieldColors.forest,
      FieldColors.water,
      FieldColors.amber,
      FieldColors.danger,
      FieldColors.ink,
      FieldColors.muted
    ]) {
      for (final background in [Colors.white, FieldColors.canvas]) {
        final ratio = (background.computeLuminance() + .05) /
            (foreground.computeLuminance() + .05);
        expect(ratio, greaterThanOrEqualTo(4.5));
      }
    }
  });

  testWidgets(
      'operator updates the selected batch and records maintenance against its chamber',
      (tester) async {
    final source = _MemoryFieldSource();
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Trays').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('MB-011'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('MB-011'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Add note'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add note'));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField), 'Inspected during morning round.');
    await tester.ensureVisible(find.text('Save'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(source.savedTable, 'addBatchNote');
    expect(source.saved!['args'], [11, 'Inspected during morning round.']);
    await tester.tap(find.text('Home').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.byType(ChamberCard), 250);
    await tester.ensureVisible(find.text('Growing chamber'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Growing chamber'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Record maintenance'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Record maintenance'));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField), 'Cleaned the tray rails.');
    await tester.ensureVisible(find.text('Save'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(source.savedTable, 'addMaintenance');
    expect(source.saved!['args'][0]['chamberId'], '7');
    expect(source.saved!['args'][0]['issue'], 'Cleaned the tray rails.');
    expect(tester.takeException(), isNull);
  });

  testWidgets('loading does not pretend the workspace has zero records',
      (tester) async {
    final source = _MemoryFieldSource()..gate = Completer<void>();
    await _launch(tester, source);
    expect(find.byType(FieldLoading), findsOneWidget);
    expect(find.text('0 active batches'), findsNothing);
    source.gate!.complete();
    await tester.pumpAndSettle();
    expect(find.textContaining(', Pat'), findsOneWidget);
    expect(find.text('Your chamber today'), findsOneWidget);
    expect(find.text('History'), findsOneWidget);
    expect(find.text('Sample records included'), findsNothing);
    expect(tester.takeException(), isNull);
    await _screenshot(tester, 'today');
  });

  testWidgets('field search finds saved batches and opens their actual details',
      (tester) async {
    final source = _MemoryFieldSource();
    await _launch(tester, source);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Scan label'), findsOneWidget);
    expect(find.text('Scan label'), findsNothing);
    expect(find.text('Find a batch, chamber or record'), findsNothing);
    expect(find.text('Trays'), findsOneWidget);
    await tester.tap(find.byTooltip('Search workspace'));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byKey(const ValueKey('global-field-query')), 'MB-011');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.text('1 saved matches'), findsOneWidget);
    await _screenshot(tester, 'workspace-search');
    await tester.tap(find.widgetWithText(ListTile, 'MB-011'));
    await tester.pumpAndSettle();
    expect(find.text('Inspect before harvest'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'field search recovers from failure and page shortcuts remain available',
      (tester) async {
    final source = _MemoryFieldSource();
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Search workspace'));
    await tester.pumpAndSettle();
    source.failLoad = true;
    await tester.enterText(
        find.byKey(const ValueKey('global-field-query')), 'Growing');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.text('Search unavailable'), findsOneWidget);
    source.failLoad = false;
    await tester.tap(find.text('Try again'));
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.text('Growing chamber'), findsOneWidget);
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Batches'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('batch-search')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'controller off never presents placeholder zeroes as measurements',
      (tester) async {
    final source = _MemoryFieldSource();
    source.records['devices']!.single['status'] = 'fault';
    source.records['telemetry_readings']!.single.addAll({
      'sensor_status': 'SYSTEM OFF',
      'temperature_c': 0,
      'humidity_percent': 0
    });
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.byType(ChamberCard), 250);
    expect(find.text('Controller off'), findsOneWidget);
    expect(find.text('0.0°C'), findsNothing);
    expect(find.text('0.0%'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'grower tabs show recorded history, tray assignments and rinse plans',
      (tester) async {
    final source = _MemoryFieldSource();
    source.records['batches']!.first['details'] = {'tray': 1};
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.tap(find.text('History'));
    await tester.pumpAndSettle();
    expect(find.text('MB-012'), findsOneWidget);
    expect(find.text('MB-011'), findsNothing);
    await tester.tap(find.text('Trays').last);
    await tester.pumpAndSettle();
    expect(find.text('Tray 2'), findsOneWidget);
    expect(find.text('Empty'), findsNWidgets(2));
    await tester.tap(find.text('Quality checks'));
    await tester.pumpAndSettle();
    expect(find.text('MB-011'), findsOneWidget);
    await tester.tap(find.text('Watering').first);
    await tester.pumpAndSettle();
    expect(find.text('No upcoming plan available.'), findsOneWidget);
    expect(source.savedTable, isNull);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'machine shows real zero readings separately from absent and powered-off sensors',
      (tester) async {
    final source = _MemoryFieldSource();
    source.records['telemetry_readings']!.first['light_lux'] = 0;
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Machine').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Conditions'), 160);
    expect(find.text('0.0 lx'), findsOneWidget);
    expect(find.text('No reading'), findsNWidgets(3));
    source.records['telemetry_readings']!.first['sensor_status'] = 'POWER_OFF';
    await tester.tap(find.byTooltip('Refresh workspace'));
    await tester.pumpAndSettle();
    expect(find.text('0.0 lx'), findsNothing);
    expect(find.textContaining('No live measurements'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('batch search and archive filters work without scanning',
      (tester) async {
    await _launch(tester, _MemoryFieldSource());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Trays').last);
    await tester.pumpAndSettle();
    expect(find.text('MB-011'), findsOneWidget);
    expect(find.text('MB-012'), findsNothing);
    await tester.tap(find.text('All').last);
    await tester.enterText(find.byKey(const ValueKey('batch-search')), 'soy');
    await tester.pumpAndSettle();
    expect(find.text('MB-012'), findsOneWidget);
    expect(find.text('MB-011'), findsNothing);
    await tester.enterText(find.byKey(const ValueKey('batch-search')), '');
    await tester.pumpAndSettle();
    await _screenshot(tester, 'batches');
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'assessment carries selected batch and stars; a failure preserves comments for retry',
      (tester) async {
    final source = _MemoryFieldSource()..failWrite = true;
    await _launch(tester, source, role: 'evaluator');
    await tester.pumpAndSettle();
    expect(find.text('Quality checks'), findsOneWidget);
    expect(find.text('Next up'), findsOneWidget);
    await tester.tap(find.text('Requests').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('MB-011 · In progress'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Score sample'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Score sample'));
    await tester.pumpAndSettle();
    for (int i = 0; i < 5; i++) {
      final star = find.byTooltip('Rate 4 out of 5').at(i);
      await tester.ensureVisible(star);
      await tester.pumpAndSettle();
      await tester.tap(star);
      await tester.pumpAndSettle();
    }
    await _screenshot(tester, 'assessment');
    await tester.enterText(find.byType(TextFormField).first,
        'Good growth; inspect humidity probe.');
    for (final retry in [false, true]) {
      source.failWrite = !retry;
      await tester.ensureVisible(find.text('Save'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Save'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Publish'));
      await tester.pumpAndSettle();
      if (!retry) {
        expect(
            find.text('Good growth; inspect humidity probe.'), findsOneWidget);
        expect(source.saved, isNull);
      }
    }
    expect(source.savedTable, 'submitEvaluation');
    expect(source.saved!['args'][0], 'review-one');
    expect(source.saved!['args'][1]['rating'], 4);
    expect(source.saved!['args'][1]['criteria'].length, 4);
    expect(source.saved!['args'][1].containsKey('evaluator_id'), isFalse);
    expect(find.byType(RecordEditor), findsNothing);
  });

  testWidgets(
      'alert failure keeps detail open and retry changes the actual record',
      (tester) async {
    final source = _MemoryFieldSource()..failWrite = true;
    await _launch(tester, source);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Machine').last);
    await tester.pumpAndSettle();
    await _screenshot(tester, 'alerts');
    await tester.ensureVisible(find.text('Inspect tank level'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Inspect tank level'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Acknowledge'));
    await tester.pumpAndSettle();
    expect(source.records['alerts']!.single['status'], 'active');
    expect(find.text('Recommended action'), findsOneWidget);
    source.failWrite = false;
    await tester.tap(find.text('Acknowledge'));
    await tester.pumpAndSettle();
    expect(source.records['alerts']!.single['status'], 'acknowledged');
    expect(find.text('Recommended action'), findsNothing);
  });

  testWidgets(
      'failed refresh retains readings but never calls the chamber connected',
      (tester) async {
    final source = _MemoryFieldSource();
    await _launch(tester, source);
    await tester.pumpAndSettle();
    source.failLoad = true;
    await tester.tap(find.byTooltip('Refresh workspace'));
    await tester.pumpAndSettle();
    expect(find.text('Showing last available records'), findsOneWidget);
    await tester.scrollUntilVisible(find.byType(ChamberCard), 250);
    expect(find.text('Unavailable'), findsOneWidget);
    expect(find.text('Recent heartbeat'), findsNothing);
    expect(find.text('25.4°C'), findsOneWidget);
    await _screenshot(tester, 'chamber-unavailable');
    source.failLoad = false;
    await tester.scrollUntilVisible(find.byTooltip('Refresh workspace'), -250);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Refresh workspace'));
    await tester.pumpAndSettle();
    expect(find.text('Showing last available records'), findsNothing);
  });

  testWidgets(
      'phone layout supports large text and actionable account settings',
      (tester) async {
    final source = _MemoryFieldSource();
    await _launch(tester, source, width: 320, scale: 1.6);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Account').last);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Alert badge'), 250);
    await tester.ensureVisible(find.byType(Switch).first);
    await tester.pumpAndSettle();
    source.failWrite = true;
    await tester.tap(find.byType(Switch).first);
    await tester.pumpAndSettle();
    expect(tester.widget<Switch>(find.byType(Switch).first).value, isTrue);
    source.failWrite = false;
    await tester.ensureVisible(find.byType(Switch).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(Switch).first);
    await tester.pumpAndSettle();
    expect(source.preferences['alerts_enabled'], isFalse);
    expect(tester.widget<Switch>(find.byType(Switch).first).value, isFalse);
    expect(tester.takeException(), isNull);
    await _screenshot(tester, 'account-large-text');
  });
}
