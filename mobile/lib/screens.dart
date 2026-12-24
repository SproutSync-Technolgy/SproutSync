import 'dart:async';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'main.dart';
import 'field_data.dart';
import 'field_widgets.dart';
import 'field_search.dart';
import 'workflow_api.dart';
import 'staff_identity.dart';
import 'auth_redirect.dart';

/// A row returned by the Supabase REST API.
typedef Record = Map<String, dynamic>;

/// Persistent record sources shared with the web workspace.
const tables = fieldTables;

/// Formats a persisted timestamp in the device's local time.
String displayDate(dynamic value) {
  final parsed = DateTime.tryParse(value?.toString() ?? '');
  return parsed == null
      ? 'Not set'
      : parsed.toLocal().toString().substring(0, 16);
}

/// Shows persisted production, evaluation and monitoring records.
class MobileWorkspace extends StatefulWidget {
  /// Creates the MobileWorkspace widget or field definition.
  const MobileWorkspace(
      {super.key,
      required this.profile,
      required this.onProfile,
      this.dataSource});

  /// The current database profile.
  final Record profile;

  /// Optional source for isolated UI testing; production uses authenticated REST.
  final FieldDataSource? dataSource;

  /// Updates the root account state after profile edits.
  final ValueChanged<Record> onProfile;
  @override
  State<MobileWorkspace> createState() => _MobileWorkspaceState();
}

class _MobileWorkspaceState extends State<MobileWorkspace>
    with WidgetsBindingObserver {
  SupabaseClient get client => Supabase.instance.client;
  late final FieldDataSource source;
  StreamSubscription<void>? changes;
  Timer? debounce, liveTimer;
  bool readingLive = false, workflowPending = false;
  Future<void>? running;
  int checkTab = 0, alertLimit = 10, batchLimit = 20;
  String? queueFilter;
  final batchInput = TextEditingController();
  final pendingIndex = <String, Record>{};
  int get unread => notices
      .where((n) =>
          (n['readBy'] as List?)?.contains('${widget.profile['id']}') != true)
      .length;
  int get badge => notificationCount + unread;

  void accept(FieldSnapshot result, {bool partial = false}) {
    final merged = {...data};
    for (final entry in result.records.entries) {
      merged[entry.key] =
          entry.value.where((r) => r['is_demo'] != true).toList();
    }
    data = merged;
    pendingIndex.clear();
    for (final check in checks) {
      if (['pending', 'in_progress'].contains(check['status'])) {
        pendingIndex.putIfAbsent('${check['batchId']}', () => check);
      }
    }
    notificationPreferences = result.preferences ?? notificationPreferences;
    unavailable = result.unavailable;
    workflowPending = partial;
    error = unavailable.isEmpty
        ? null
        : 'Could not refresh: ${unavailable.join(', ')}.';
    if (!partial && unavailable.isEmpty) lastSync = DateTime.now();
    loading = false;
  }

  Future<void> refreshLive() async {
    if (readingLive ||
        refreshing ||
        loading ||
        (tab != 2 && (tab != 0 || evaluator || history)) ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return;
    }
    final live = source;
    if (live is! SupabaseFieldDataSource) return;
    readingLive = true;
    final before = generation;
    try {
      final next = await live.loadLive();
      if (!mounted || generation != before) return;
      setState(() {
        data = {...data, ...next.records};
        unavailable = [
          ...unavailable
              .where((n) => n != 'devices' && n != 'telemetry readings'),
          ...next.unavailable
        ];
        if (!unavailable.contains('workspace')) {
          error = unavailable.isEmpty
              ? null
              : 'Could not refresh: ${unavailable.join(', ')}.';
        }
      });
    } finally {
      readingLive = false;
    }
  }

  DateTime? lastSync;
  List<String> unavailable = [];
  bool refreshing = false;
  String batchSearch = "", batchFilter = "Active", alertFilter = "Open";
  Map<String, List<Record>> data = {for (final table in tables) table: []};
  int tab = 0, generation = 0;
  bool loading = true, busy = false;
  String? error;
  Timer? timer;
  Record notificationPreferences = {
    'alerts_enabled': true,
    'harvest_enabled': true
  };
  int get notificationCount => alerts
      .where((alert) =>
          alert['status'] != 'resolved' &&
          (alert['category'] == 'harvest'
              ? notificationPreferences['harvest_enabled'] == true
              : notificationPreferences['alerts_enabled'] == true))
      .length;
  bool get operator => widget.profile['role'] == 'operator';
  bool get evaluator => widget.profile['role'] == 'evaluator';
  String get roleLabel => operator ? 'Grower' : 'Evaluator';
  String get rolePurpose => operator
      ? 'Run production and record human actions. Live sensing and safety interlocks remain with the chamber controller.'
      : 'Review shared evidence independently. Your assessment never replaces a machine reading; document a mismatch for follow-up.';
  List<Record> get alerts => data['alerts']!;
  List<Record> get batches => data['batches']!;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    source = widget.dataSource ??
        SupabaseFieldDataSource(client, onCoreReady: (snapshot) {
          if (mounted && loading) {
            setState(() => accept(snapshot, partial: true));
          }
        });
    changes = source.changes.listen((_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        debounce ??= Timer(const Duration(seconds: 5), () {
          debounce = null;
          if (mounted &&
              WidgetsBinding.instance.lifecycleState ==
                  AppLifecycleState.resumed) {
            if (!refreshing) unawaited(refresh());
          }
        });
      }
    });
    unawaited(refresh());
    liveTimer = Timer.periodic(
        const Duration(seconds: 10), (_) => unawaited(refreshLive()));
    timer = Timer.periodic(const Duration(seconds: 60), (_) {
      if (!refreshing &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        unawaited(refresh());
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(refresh());
    } else {
      debounce?.cancel();
      debounce = null;
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    liveTimer?.cancel();
    batchInput.dispose();
    debounce?.cancel();
    unawaited(changes?.cancel());
    unawaited(source.dispose());
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> refresh() =>
      running ??= fetchWorkspace().whenComplete(() => running = null);

  Future<void> afterWrite() async {
    // A refresh started before the write may have returned the previous state.
    await running;
    if (mounted) await refresh();
  }

  Future<void> fetchWorkspace() async {
    final request = ++generation;
    setState(() => refreshing = true);
    try {
      final result = await source.load(widget.profile['id'] as int);
      if (mounted && request == generation) {
        setState(() {
          refreshing = false;
          accept(result);
        });
      }
    } catch (e) {
      if (mounted && request == generation) {
        setState(() {
          error = readableError(e);
          unavailable = ['workspace'];
          loading = false;
          workflowPending = false;
          refreshing = false;
        });
      }
    }
  }

  void toast(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  String deviceName(dynamic id) =>
      data['devices']!
          .where((d) => d['id'] == id)
          .map((d) => d['name'].toString())
          .firstOrNull ??
      'Device $id';
  String batchName(dynamic id) =>
      batches
          .where((b) => b['id'] == id)
          .map((b) => b['code'].toString())
          .firstOrNull ??
      'All batches';
  Future<void> searchWorkspace() async {
    final result = await Navigator.push<Record>(
        context,
        MaterialPageRoute(
            builder: (_) => FieldSearchPage(search: source.search)));
    if (!mounted || result == null) return;
    if (result['kind'] == 'page') {
      setState(() {
        tab = result['destination'] as int;
        if (evaluator && tab == 1) checkTab = 2;
      });
      return;
    }
    final payload = Map<String, dynamic>.from(result['payload'] as Map);
    if (result['kind'] == 'batch') {
      final existing =
          batches.where((b) => b['id'] == payload['id']).firstOrNull;
      if (existing?['details'] != null) {
        payload['details'] = existing!['details'];
      }
    }
    final table = {
      'batch': 'batches',
      'device': 'devices',
      'alert': 'alerts',
      'evaluation': 'evaluations',
      'maintenance': 'maintenance_records',
      'evidence': 'evidence_records',
      'schedule': 'irrigation_schedules'
    }[result['kind']];
    if (table != null) {
      setState(() {
        data[table] = [
          payload,
          ...data[table]!.where((row) => row['id'] != payload['id'])
        ];
      });
    }
    if (result['kind'] == 'batch') {
      await showBatch(payload);
      return;
    }
    if (result['kind'] == 'device') {
      await showDeviceSnapshot(payload);
      return;
    }
    if (result['kind'] == 'alert') {
      await showAlert(payload);
      return;
    }
    const labels = {
      'notes': 'Notes',
      'comments': 'Observations',
      'rating': 'Rating out of 5',
      'result': 'Result',
      'category': 'Category',
      'duration_seconds': 'Duration (seconds)',
      'volume_ml': 'Water delivered (ml)',
      'next_run_at': 'Planned time',
      'performed_at': 'Performed',
      'occurred_at': 'Event time',
      'recorded_at': 'Recorded',
      'created_at': 'Created',
      'evaluator_email': 'Evaluator email',
      'action': 'Action',
      'resource': 'Record'
    };
    await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (sheet) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 32),
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${result['title']}',
                      style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 8),
                  const Text('Saved workspace record',
                      style: TextStyle(color: FieldColors.muted)),
                  for (final entry in labels.entries)
                    if (payload[entry.key] != null &&
                        '${payload[entry.key]}'.isNotEmpty)
                      Padding(
                          padding: const EdgeInsets.only(top: 18),
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(entry.value,
                                    style: const TextStyle(
                                        fontSize: 12,
                                        color: FieldColors.muted)),
                                const SizedBox(height: 4),
                                Text(entry.key.endsWith('_at')
                                    ? displayDate(payload[entry.key])
                                    : '${payload[entry.key]}')
                              ])),
                  const SizedBox(height: 24),
                  SizedBox(
                      width: double.infinity,
                      child: OutlinedButton(
                          onPressed: () => Navigator.pop(sheet),
                          child: const Text('Close'))),
                ])));
  }

  Future<void> signOut() async {
    final yes = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
                title: const Text('Are you sure you want to sign out?'),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Sign out'))
                ]));
    if (yes != true || !mounted) return;
    try {
      await client.auth.signOut(scope: SignOutScope.local);
    } catch (e) {
      toast(readableError(e));
    }
  }

  List<Record> get checks => data['workflow_evaluations'] ?? [];
  List<Record> get notices => data['workflow_notices'] ?? [];
  bool get canWrite =>
      source.workflowEnabled &&
      !workflowPending &&
      !unavailable.any((reason) =>
          ['workflow history', 'workspace', 'batches'].contains(reason));
  Record? checkFor(Record batch) => pendingIndex['${batch['id']}'];

  Future<void> execute(
      String action, List<dynamic> args, String success) async {
    if (busy || !canWrite) return;
    setState(() => busy = true);
    try {
      await source.act(action, args);
      if (!mounted) return;
      await afterWrite();
      toast(success);
    } catch (e) {
      toast(readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> edit(String title, List<InputField> fields, String action,
      List<dynamic> Function(Map<String, String>) args) async {
    if (!canWrite) return;
    final saved = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
            builder: (_) => RecordEditor(
                title: title,
                fields: fields,
                onSave: (v) => source.act(action, args(v)))));
    if (!mounted || saved != true) return;
    await afterWrite();
    toast('Record saved.');
  }

  Future<void> startBatch() async {
    final busyTrays = {
      for (final b in batches)
        if (b['status'] == 'active') b['details']?['tray']
    };
    final options = {
      for (int i = 1; i <= 3; i++)
        if (!busyTrays.contains(i)) '$i': 'Tray $i'
    };
    if (options.isEmpty) {
      toast('All trays are occupied. Finish harvesting and cleaning first.');
      return;
    }
    await edit(
        'Start a batch',
        [
          InputField('tray', 'Empty tray', options: options),
          const InputField('lot', 'Seed lot code'),
          const InputField('kg', 'Seed weight (0.5–3 kg)', numeric: true),
          const InputField('notes', 'Notes', required: false, multiline: true)
        ],
        'startBatch', (v) {
      final kg = double.tryParse(v['kg']!);
      if (kg == null || !kg.isFinite || kg < .5 || kg > 3) {
        throw const WorkflowFailure('Use a seed weight from 0.5 to 3 kg.');
      }
      if (!RegExp(r'^[A-Za-z0-9-]{4,120}$').hasMatch(v['lot']!)) {
        throw const WorkflowFailure(
            'Use at least four letters, numbers or hyphens for the lot.');
      }
      return [
        {
          'tray': int.parse(v['tray']!),
          'seedKg': kg,
          'seedLot': v['lot']!.toUpperCase(),
          'notes': v['notes']
        }
      ];
    });
  }

  Future<void> harvest(Record b) => edit(
          'Record harvest',
          const [
            InputField('good', 'Marketable weight (kg)', numeric: true),
            InputField('reject', 'Rejected weight (kg)', numeric: true),
            InputField('reason', 'Reason for rejection or none')
          ],
          'recordHarvest', (v) {
        final good = double.tryParse(v['good']!),
            reject = double.tryParse(v['reject']!);
        if (good == null ||
            reject == null ||
            !good.isFinite ||
            !reject.isFinite ||
            good < 0 ||
            reject < 0 ||
            good + reject <= 0) {
          throw const WorkflowFailure(
              'Enter both weights. Their total must be positive.');
        }
        return [
          b['id'],
          {
            'marketableKg': good,
            'rejectedKg': reject,
            'reason': v['reason'],
            'at': DateTime.now().toUtc().toIso8601String()
          }
        ];
      });

  Future<void> clean(Record batch) async {
    const steps = [
      'Tray washed and rinsed',
      'Spray nozzles flushed',
      'Drain line cleared',
      'Approved sanitizing cycle finished',
      'Looked clean and smelled fresh'
    ];
    final checked = <String>{};
    bool saving = false;
    String problem = '';
    final done = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (ctx) => StatefulBuilder(
            builder: (ctx, change) => PopScope(
                canPop: !saving,
                child: AlertDialog(
                    title: const Text('Release clean tray'),
                    content: SingleChildScrollView(
                        child:
                            Column(mainAxisSize: MainAxisSize.min, children: [
                      for (final step in steps)
                        CheckboxListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(step),
                            value: checked.contains(step),
                            onChanged: saving
                                ? null
                                : (yes) => change(() {
                                      if (yes == true) {
                                        checked.add(step);
                                      } else {
                                        checked.remove(step);
                                      }
                                    })),
                      if (problem.isNotEmpty)
                        Text(problem,
                            style: const TextStyle(color: FieldColors.danger))
                    ])),
                    actions: [
                      TextButton(
                          onPressed: saving ? null : () => Navigator.pop(ctx),
                          child: const Text('Cancel')),
                      TextButton(
                          onPressed: saving || checked.length != 5
                              ? null
                              : () async {
                                  change(() => saving = true);
                                  try {
                                    await source.act('recordSanitation',
                                        [batch['id'], steps]);
                                    if (ctx.mounted) Navigator.pop(ctx, true);
                                  } catch (e) {
                                    if (ctx.mounted) {
                                      change(() {
                                        saving = false;
                                        problem = readableError(e);
                                      });
                                    }
                                  }
                                },
                          child: Text(saving ? 'Saving…' : 'Release tray'))
                    ]))));
    if (done == true && mounted) await refresh();
  }

  Future<void> rate(Record b, Record check) {
    const metrics = [
      'Appearance & color',
      'Length & uniformity',
      'Freshness & odor',
      'Texture & crispness'
    ];
    return edit(
        'Review ${b["code"]}',
        [
          for (final label in metrics) InputField(label, label, stars: true),
          const InputField('rating', 'Overall rating', stars: true),
          const InputField(
              'observations', 'Observations (minimum 10 characters)',
              multiline: true),
          const InputField('discrepancy', 'Differences from readings',
              required: false, maxLength: 1000),
        ],
        'submitEvaluation', (v) {
      if (v['observations']!.length < 10) {
        throw const WorkflowFailure(
            'Describe the sample in at least 10 characters.');
      }
      return [
        check['id'],
        {
          'rating': int.parse(v['rating']!),
          'criteria': {for (final key in metrics) key: int.parse(v[key]!)},
          'observations': v['observations'],
          'discrepancy': v['discrepancy'],
          'photo': false
        }
      ];
    });
  }

  List<Widget> batchActions(Record batch, BuildContext sheet) {
    final check = checkFor(batch);
    final id = batch['id'];
    final stage = batch['stage'];
    Widget button(String label, Future<void> Function() run) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: FilledButton(
            onPressed: busy || !canWrite
                ? null
                : () {
                    Navigator.pop(sheet);
                    unawaited(run());
                  },
            child: Text(label)));
    if (evaluator && check != null) {
      final mine = check['evaluatorId'] == '${widget.profile['id']}';
      return [
        if (check['notes'] != null) Text('${check["notes"]}'),
        if (check['status'] == 'pending' &&
            (mine || check['evaluatorId'] == null))
          button(
              'Take request',
              () => execute('claimEvaluation', [check['id']],
                  'Request assigned to you.')),
        if (mine && check['status'] == 'in_progress')
          button('Score sample', () => rate(batch, check))
      ];
    }
    if (!operator ||
        batch['owner_id'] != widget.profile['id'] ||
        batch['status'] != 'active') {
      return [];
    }
    return [
      if (stage == 'soaking')
        button('Begin growing',
            () => execute('beginGrowing', [id], 'Growing stage recorded.')),
      if (['growing', 'rinsing'].contains(stage))
        button('Mark ready',
            () => execute('markReady', [id], 'Batch marked ready.')),
      if (stage == 'ready') button('Record harvest', () => harvest(batch)),
      if (['ready', 'harvested'].contains(stage) && check == null)
        button(
            'Request quality check',
            () => edit(
                'Request quality check',
                const [
                  InputField('notes', 'Sample handoff details',
                      maxLength: 300, required: false)
                ],
                'requestEvaluation',
                (v) => [id, null, v['notes']])),
      if (stage == 'harvested')
        button('Cleaning checklist', () => clean(batch)),
      button(
          'Add note',
          () => edit(
              'Add note',
              const [InputField('note', 'Observation', maxLength: 1000)],
              'addBatchNote',
              (v) => [id, v['note']])),
    ];
  }

  Future<void> showAlert(Record alert) async {
    await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (sheetContext) => StatefulBuilder(
            builder: (sheetContext, setSheetState) => Padding(
                padding: const EdgeInsets.all(24),
                child: SingleChildScrollView(
                    child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                      Text(alert['title'],
                          style: const TextStyle(
                              fontSize: 23, fontWeight: FontWeight.bold)),
                      const SizedBox(height: 8),
                      Text(
                          alert['batch_id'] == null
                              ? 'No batch linked'
                              : 'Batch ${batchName(alert['batch_id'])}',
                          style: const TextStyle(
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF52665A))),
                      const SizedBox(height: 12),
                      Text(alert['message']),
                      const SizedBox(height: 20),
                      const Text('Recommended action',
                          style: TextStyle(fontWeight: FontWeight.bold)),
                      Text(alert['recommended_action'].toString().isEmpty
                          ? 'Inspect the device and its readings.'
                          : alert['recommended_action']),
                      const SizedBox(height: 20),
                      if (canWrite && operator && alert['status'] != 'resolved')
                        Row(
                          children: [
                            for (final status in ['acknowledged', 'resolved'])
                              Expanded(
                                  child: Padding(
                                      padding: const EdgeInsets.all(4),
                                      child: FilledButton.tonal(
                                          onPressed: busy
                                              ? null
                                              : () async {
                                                  setSheetState(
                                                      () => busy = true);
                                                  try {
                                                    if (status == 'resolved') {
                                                      Navigator.pop(
                                                          sheetContext);
                                                      await edit(
                                                          'Resolve alert',
                                                          const [
                                                            InputField('note',
                                                                'What resolved the issue?',
                                                                multiline: true)
                                                          ],
                                                          'resolveAlert',
                                                          (v) => [
                                                                alert['id'],
                                                                v['note']
                                                              ]);
                                                      return;
                                                    }
                                                    await source.act('ackAlert',
                                                        [alert['id'], '']);
                                                    if (sheetContext.mounted) {
                                                      Navigator.pop(
                                                          sheetContext);
                                                    }
                                                    await refresh();
                                                    toast(status == 'resolved'
                                                        ? 'Alert resolved.'
                                                        : 'Alert acknowledged.');
                                                  } catch (e) {
                                                    toast(readableError(e));
                                                  } finally {
                                                    if (mounted) busy = false;
                                                    if (sheetContext.mounted) {
                                                      setSheetState(() {});
                                                    }
                                                  }
                                                },
                                          child: Text(status == 'resolved'
                                              ? 'Resolve'
                                              : 'Acknowledge'))))
                          ],
                        ),
                      TextButton(
                          onPressed:
                              busy ? null : () => Navigator.pop(sheetContext),
                          child: const Text('Close')),
                    ])))));
  }

  Future<void> showBatch(Record batch) async {
    final evidence = data['evidence_records']!
        .where((e) => e['batch_id'] == batch['id'])
        .toList();
    final reviews = data['evaluations']!
        .where((e) => e['batch_id'] == batch['id'])
        .toList();
    await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (sheetContext) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 4, 24, 28),
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('${batch['code']}',
                      style: Theme.of(context).textTheme.headlineMedium),
                  Text('${batch['seed_type']} · Operator #${batch['owner_id']}',
                      style: const TextStyle(color: FieldColors.muted)),
                  const SizedBox(height: 14),
                  Wrap(spacing: 8, children: [
                    FieldTag('${batch['stage']}'),
                    FieldTag('${batch['status']}'),
                    if (batch['details']?['tray'] != null)
                      FieldTag('Tray ${batch['details']['tray']}')
                  ]),
                  const SizedBox(height: 16),
                  Text(
                      'Started: ${displayDate(batch['started_at'])}\nTarget harvest: ${displayDate(batch['target_harvest_at'])}'),
                  if ('${batch['notes'] ?? ''}'.trim().isNotEmpty)
                    section('Operator notes', [Text('${batch['notes']}')]),
                  section('Recent shared evidence', [
                    const Text(
                        'Matching items from the latest 50 visible evidence records.',
                        style:
                            TextStyle(fontSize: 12, color: FieldColors.muted)),
                    if (evidence.isEmpty)
                      const Text(
                          'No recent evidence available for this batch.'),
                    for (final item in evidence.take(5))
                      ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.fact_check_outlined),
                          title: Text('${item['title']}'),
                          subtitle: Text(
                              '${item['result']} · ${displayDate(item['recorded_at'])}\n${item['notes'] ?? ''}')),
                  ]),
                  section('Recent human assessments', [
                    const Text(
                        'Matching items from the latest 50 visible assessments.',
                        style:
                            TextStyle(fontSize: 12, color: FieldColors.muted)),
                    if (reviews.isEmpty)
                      const Text(
                          'No recent assessment available for this batch.'),
                    for (final item in reviews.take(5))
                      ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.star_outline,
                              color: FieldColors.amber),
                          title: Text(
                              '${item['rating']}/5 · Evaluator #${item['evaluator_id']}'),
                          subtitle: Text(
                              '${item['comments']}\n${displayDate(item['created_at'])}')),
                  ]),
                  const SizedBox(height: 18),
                  if (batch['details']?['seedLot'] != null)
                    Text('Seed lot · ${batch["details"]["seedLot"]}'),
                  for (final note in batch['details']?['operatorNotes'] ?? [])
                    Text('${note["by"]} · ${note["text"]}'),
                  ...batchActions(batch, sheetContext),
                ])));
  }

  Future<void> recordMaintenance([Record? selectedDevice]) async {
    Record? device = selectedDevice;
    if (device == null) {
      final code = await Navigator.of(context).push<String>(MaterialPageRoute(
          builder: (_) => const DeviceScanner(
              title: 'Scan equipment for maintenance',
              helper:
                  'Use the camera to identify the chamber before recording work.',
              manualLabel: 'Or enter equipment serial number')));
      if (!mounted || code == null) return;
      final normalized = code.trim().toLowerCase();
      device = data['devices']!
          .where((item) =>
              item['serial_number'].toString().toLowerCase() == normalized ||
              item['name'].toString().toLowerCase() == normalized)
          .firstOrNull;
    }
    if (device == null) {
      toast('No registered equipment matches that serial number.');
      return;
    }
    await edit(
        'Record maintenance',
        const [
          InputField('issue', 'What was inspected or changed?',
              multiline: true),
        ],
        'addMaintenance',
        (v) => [
              {
                'chamberId': '${device!['id']}',
                'kind': 'record',
                'issue': v['issue'],
                'priority': 'medium',
                'photo': false
              }
            ]);
  }

  Future<void> scanWorkspace() async {
    final code = await Navigator.of(context).push<String>(MaterialPageRoute(
        builder: (_) => const DeviceScanner(
            title: 'Scan batch or chamber',
            helper:
                'Scan a label where the work happens to open its shared record.',
            manualLabel: 'Or enter batch code or serial number')));
    if (!mounted || code == null) return;
    final normalized = labelIdentity(code).toLowerCase();
    if (normalized.isEmpty) {
      toast('Use a printed batch code, chamber serial, or SproutSync label.');
      return;
    }
    final batch = batches
        .where((item) => item['code'].toString().toLowerCase() == normalized)
        .firstOrNull;
    if (batch != null) {
      await showBatch(batch);
      return;
    }
    final device = data['devices']!
        .where((item) =>
            item['serial_number'].toString().toLowerCase() == normalized ||
            item['name'].toString().toLowerCase() == normalized)
        .firstOrNull;
    if (device != null) {
      await showDeviceSnapshot(device);
      return;
    }
    toast(operator
        ? 'No linked record matches that label. Check the code or register equipment in the web workspace.'
        : 'No shared batch or chamber matches that label. Ask the operator to confirm access.');
  }

  Record? readingFor(Record device) => data['telemetry_readings']!
      .where((item) => item['device_id'] == device['id'])
      .firstOrNull;

  Future<void> showDeviceSnapshot(Record device) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) => SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ChamberCard(
                    device: device,
                    reading: readingFor(device),
                    sourceUnavailable: sensorUnavailable),
                section('Chamber record', [
                  Text(
                      'Last heartbeat: ${displayDate(device['last_seen_at'])}'),
                  if (device['firmware_version'] != null)
                    Text('Firmware: ${device['firmware_version']}'),
                  const SizedBox(height: 12),
                  const Text(
                      'A saved schedule is a plan. This screen does not start a pump or confirm a completed rinse.'),
                ]),
                section(
                    'Recent maintenance',
                    [
                      ...data['maintenance_records']!,
                      for (final task
                          in data['workflow_maintenance'] ?? <Record>[])
                        <String, dynamic>{
                          'device_id': int.tryParse('${task["chamberId"]}'),
                          'notes': task["issue"],
                          'performed_at': task["at"]
                        }
                    ]
                        .where((m) => m['device_id'] == device['id'])
                        .take(5)
                        .map((m) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text('${m['notes']}'),
                            subtitle: Text(displayDate(m['performed_at']))))
                        .toList()),
                if (canWrite && operator)
                  Padding(
                      padding: const EdgeInsets.only(top: 16),
                      child: FilledButton.icon(
                          onPressed: () {
                            Navigator.pop(sheetContext);
                            unawaited(recordMaintenance(device));
                          },
                          icon: const Icon(Icons.build_outlined),
                          label: const Text('Record maintenance'))),
              ])),
    );
  }

  bool get sensorUnavailable => unavailable.any(
      (name) => ['workspace', 'devices', 'telemetry readings'].contains(name));

  Widget empty(String text) => Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
          color: FieldColors.mint, borderRadius: BorderRadius.circular(18)),
      child: Row(children: [
        const Icon(Icons.info_outline, color: FieldColors.forest, size: 20),
        const SizedBox(width: 10),
        Expanded(
            child: Text(text,
                style: const TextStyle(
                    fontSize: 14, color: FieldColors.ink, height: 1.35)))
      ]));

  Widget section(String title, List<Widget> children) => Padding(
      padding: const EdgeInsets.only(top: 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(title,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        ...children
      ]));
  String get firstName {
    final raw = '${widget.profile['first_name'] ?? ''}'.trim();
    final fallback =
        '${widget.profile['display_name'] ?? ''}'.split(',').last.trim();
    final name = (raw.isEmpty || raw.contains(',') ? fallback : raw)
        .split(RegExp(r'\s+'))
        .first;
    return name.isEmpty
        ? (operator ? 'grower' : 'checker')
        : name[0].toUpperCase() + name.substring(1).toLowerCase();
  }

  bool history = false;
  int traySection = 0;

  Widget segments(List<String> names, int index, ValueChanged<int> select,
          {bool dark = false}) =>
      Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
              color: dark ? Colors.white12 : const Color(0xffe5eae4),
              borderRadius: BorderRadius.circular(25)),
          child: Row(children: [
            for (var i = 0; i < names.length; i++)
              Expanded(
                  child: Semantics(
                      selected: index == i,
                      child: TextButton(
                          onPressed: () => select(i),
                          style: TextButton.styleFrom(
                              minimumSize: const Size(0, 36),
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 2, vertical: 6),
                              backgroundColor: i == index
                                  ? (dark ? FieldColors.lime : Colors.white)
                                  : Colors.transparent,
                              foregroundColor: dark && i != index
                                  ? Colors.white
                                  : FieldColors.ink),
                          child: Text(names[i],
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                  fontSize: 12, fontWeight: FontWeight.w700)))))
          ]));

  List<Record> get queue {
    final rows = batches.where((b) {
      final c = checkFor(b);
      return c != null &&
          (c['evaluatorId'] == null ||
              '${c['evaluatorId']}' == '${widget.profile["id"]}');
    }).toList();
    rows.sort((a, b) => '${checkFor(a)?["requestedAt"] ?? ""}'
        .compareTo('${checkFor(b)?["requestedAt"] ?? ""}'));
    return rows;
  }

  String get initials {
    final words = '${widget.profile["display_name"] ?? firstName}'
        .split(RegExp(r'\s+'))
        .where((v) => v.isNotEmpty);
    return words.isEmpty
        ? 'S'
        : words.take(2).map((v) => v.characters.first.toUpperCase()).join();
  }

  bool rated(Record c) =>
      c['status'] == 'completed' &&
      '${c["evaluatorId"]}' == '${widget.profile["id"]}';
  Widget overviewHeader() {
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? 'Good morning'
        : hour < 18
            ? 'Good afternoon'
            : 'Good evening';
    final waiting = evaluator ? queue : <Record>[];
    final fresh =
        waiting.where((b) => checkFor(b)?['status'] == 'pending').length;
    return Container(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
        decoration: const BoxDecoration(
            color: FieldColors.ink,
            borderRadius: BorderRadius.vertical(bottom: Radius.circular(32))),
        child: Column(children: [
          Row(children: [
            Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                  Text('$greeting, $firstName',
                      style: const TextStyle(
                          color: FieldColors.lime,
                          fontSize: 12,
                          fontWeight: FontWeight.w700)),
                  Text(evaluator ? 'Quality checks' : 'Your chamber today',
                      style: const TextStyle(
                          fontFamily: 'Fraunces',
                          fontSize: 25,
                          height: 1.15,
                          fontWeight: FontWeight.w600,
                          color: Colors.white))
                ])),
            bell(dark: true),
            IconButton(
                tooltip: 'Open account',
                padding: EdgeInsets.zero,
                onPressed: () => setState(() => tab = 3),
                icon: CircleAvatar(
                    backgroundColor: FieldColors.lime,
                    foregroundColor: FieldColors.ink,
                    child: Text(initials,
                        style: const TextStyle(
                            fontSize: 14, fontWeight: FontWeight.w800))))
          ]),
          const SizedBox(height: 14),
          if (evaluator)
            Row(children: [
              for (final v in [
                (fresh, 'New', 'pending'),
                (waiting.length - fresh, 'Checking', 'in_progress'),
                (ratings.length, 'Rated', 'completed')
              ])
                Expanded(
                    child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: Material(
                            borderRadius: BorderRadius.circular(16),
                            color: Colors.white12,
                            child: InkWell(
                                borderRadius: BorderRadius.circular(16),
                                onTap: () => openChecks(v.$3),
                                child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                        vertical: 10),
                                    child: Column(children: [
                                      Text(canWrite ? '${v.$1}' : '—',
                                          style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 19,
                                              fontWeight: FontWeight.w800)),
                                      Text(v.$2,
                                          style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600))
                                    ]))))))
            ])
          else
            segments(['Today', 'History'], history ? 1 : 0,
                (i) => setState(() => history = i == 1),
                dark: true)
        ]));
  }

  List<Record> get ratings {
    final rows = checks
        .where((c) =>
            c['status'] == 'completed' &&
            (evaluator
                ? rated(c)
                : '${c['operatorId']}' == '${widget.profile['id']}'))
        .toList();
    rows.sort((a, b) => '${b['completedAt']}'.compareTo('${a['completedAt']}'));
    return rows;
  }

  void openChecks([String? status]) => setState(() {
        tab = 1;
        checkTab = status == 'completed' ? 1 : 0;
        queueFilter = checkTab == 0 ? status : null;
      });

  String batchInfo(Record batch) {
    final owner = (data['workflow_people'] ?? <Record>[])
        .where((p) => '${p['id']}' == '${batch['owner_id']}')
        .firstOrNull;
    final org = '${owner?['org'] ?? ''}'.trim();
    final tray = batch['details']?['tray'];
    return [
      if (evaluator && org.isNotEmpty) org else batch['seed_type'] ?? 'Sprouts',
      if (tray != null) 'Tray $tray',
      if (batch['stage'] != null) batch['stage']
    ].join(' · ');
  }

  Widget cropPhoto(
          BuildContext context, Widget child, int? frame, bool immediate) =>
      frame != null
          ? child
          : const ColoredBox(
              color: FieldColors.ink,
              child: Center(
                  child: Icon(Icons.spa_outlined,
                      size: 25, color: FieldColors.lime)));

  Widget requestCard(Record batch, {bool feature = false}) {
    final check = checkFor(batch)!;
    final pending = check['status'] == 'pending';
    final date = DateTime.tryParse('${check['requestedAt']}');
    final age = date == null
        ? ''
        : readingAge(date.toIso8601String(), DateTime.now()).toLowerCase();
    final title =
        '${batch['code']} · ${pending ? 'New request' : 'In progress'}';
    final photo =
        'assets/${batch['stage'] == 'soaking' ? 'sprouts-early-day1' : 'sprouts-growing-day3'}.jpg';
    return Card(
        margin: const EdgeInsets.only(bottom: 10),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
            onTap: () => showBatch(batch),
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (feature)
                    Stack(alignment: Alignment.bottomLeft, children: [
                      SizedBox(
                          height: 130,
                          width: double.infinity,
                          child: Image.asset(photo,
                              frameBuilder: cropPhoto,
                              fit: BoxFit.cover,
                              cacheWidth: 720,
                              excludeFromSemantics: true)),
                      Positioned.fill(
                          child: DecoratedBox(
                              decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                      begin: Alignment.topCenter,
                                      end: Alignment.bottomCenter,
                                      colors: [
                            Colors.transparent,
                            Colors.black.withValues(alpha: .78)
                          ])))),
                      Padding(
                          padding: const EdgeInsets.all(15),
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                    age.isEmpty
                                        ? 'Oldest request'
                                        : 'Oldest request · $age',
                                    style: const TextStyle(
                                        color: FieldColors.lime,
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700)),
                                Text(title,
                                    style: const TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w800,
                                        fontSize: 17))
                              ]))
                    ]),
                  Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(children: [
                        if (!feature) ...[
                          ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.asset(photo,
                                  frameBuilder: cropPhoto,
                                  width: 54,
                                  height: 58,
                                  cacheWidth: 160,
                                  fit: BoxFit.cover,
                                  excludeFromSemantics: true)),
                          const SizedBox(width: 12)
                        ],
                        Expanded(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                              if (!feature)
                                Text(title,
                                    style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w800)),
                              Text(batchInfo(batch),
                                  style: TextStyle(
                                      color: feature
                                          ? FieldColors.ink
                                          : FieldColors.muted,
                                      fontSize: feature ? 14 : 12,
                                      fontWeight: feature
                                          ? FontWeight.w700
                                          : FontWeight.w500)),
                              if (!feature && age.isNotEmpty)
                                Text('Requested $age',
                                    style: const TextStyle(
                                        fontSize: 12, color: FieldColors.muted))
                            ])),
                        if (feature)
                          FieldTag(pending ? 'Review →' : 'Continue →')
                        else
                          const Icon(Icons.chevron_right, size: 20)
                      ]))
                ])));
  }

  Widget ratingRow(Record check) {
    final batch =
        batches.where((b) => '${b['id']}' == '${check['batchId']}').firstOrNull;
    return Card(
        child: ListTile(
            leading:
                const Icon(Icons.verified_outlined, color: FieldColors.forest),
            title: Text('Batch ${batch?['code'] ?? check['batchId']}',
                style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(displayDate(check['completedAt'])),
            trailing: FieldTag('${check['rating'] ?? '—'} / 5'),
            onTap: batch == null ? null : () => showBatch(batch)));
  }

  List<Widget> requestPanel() {
    final waiting = queue
        .where(
            (b) => queueFilter == null || checkFor(b)?['status'] == queueFilter)
        .toList();
    final completed = ratings;
    return [
      segments(
          ['To check', 'Rated', 'Batches'],
          checkTab,
          (i) => setState(() {
                checkTab = i;
                queueFilter = null;
              })),
      const SizedBox(height: 16),
      if (checkTab == 0) ...[
        if (queueFilter != null)
          Align(
              alignment: Alignment.centerLeft,
              child: InputChip(
                  label: Text(queueFilter == 'pending' ? 'New' : 'Checking'),
                  onDeleted: () => setState(() => queueFilter = null))),
        if (!canWrite)
          empty(workflowPending
              ? 'Loading requests…'
              : 'Requests unavailable. Pull down to refresh.')
        else if (waiting.isEmpty) ...[
          empty(queueFilter == null
              ? 'No requests waiting.'
              : 'No requests in this group.'),
          TextButton(
              onPressed: () => setState(() {
                    checkTab = 2;
                    queueFilter = null;
                  }),
              child: Text('View shared batches (${batches.length})'))
        ] else
          ...waiting.map((b) => requestCard(b)),
      ] else if (checkTab == 1) ...[
        if (!canWrite)
          empty(workflowPending
              ? 'Loading ratings…'
              : 'Ratings unavailable. Pull down to refresh.')
        else if (completed.isEmpty)
          empty('Your completed quality checks will appear here.')
        else
          ...completed.map(ratingRow)
      ]
    ];
  }

  List<Widget> checkerHome() {
    final waiting = queue;
    final completed = ratings;
    return [
      section('Next up', [
        if (!canWrite)
          empty(workflowPending
              ? 'Loading requests…'
              : 'Requests unavailable. Pull down to refresh.')
        else if (waiting.isEmpty)
          empty(
              'No requests waiting. A grower can request a check for a shared batch.')
        else
          requestCard(waiting.first, feature: true)
      ]),
      if (waiting.length > 1)
        section('Also waiting',
            waiting.skip(1).take(2).map((b) => requestCard(b)).toList()),
      if (waiting.isNotEmpty)
        TextButton(
            onPressed: () => openChecks(),
            child: const Text('See all requests')),
      if (waiting.isEmpty && batches.isNotEmpty) ...[
        section('Shared batches', batchCards(batches.take(2).toList())),
        TextButton(
            onPressed: () => setState(() {
                  tab = 1;
                  checkTab = 2;
                }),
            child: const Text('See all shared batches'))
      ],
      if (completed.isNotEmpty)
        section('Recently rated', completed.take(3).map(ratingRow).toList()),
      if (waiting.isEmpty && completed.isEmpty)
        OutlinedButton.icon(
            onPressed: () => setState(() => tab = 2),
            icon: const Icon(Icons.thermostat_outlined),
            label: const Text('View conditions'))
    ];
  }

  List<Record> get plans => data['irrigation_schedules']!
      .where((item) =>
          item['enabled'] == true &&
          (DateTime.tryParse('${item["next_run_at"]}')
                  ?.isAfter(DateTime.now()) ??
              false))
      .toList()
    ..sort((a, b) => '${a["next_run_at"]}'.compareTo('${b["next_run_at"]}'));

  List<Widget> home() {
    final active = batches.where((b) => b['status'] == 'active').toList();
    final openAlerts = alerts.where((a) => a['status'] != 'resolved').toList()
      ..sort((a, b) => (a['severity'] == 'critical' ? 0 : 1)
          .compareTo(b['severity'] == 'critical' ? 0 : 1));
    final schedules = plans;
    if (history && !evaluator) {
      final finished = batches.where((b) => b['status'] == 'archived').toList();
      final repairs = [
        ...data['maintenance_records']!,
        ...(data['workflow_maintenance'] ?? <Record>[])
      ];
      return [
        section(
            'Finished batches',
            finished.isEmpty
                ? [empty('No finished batches.')]
                : batchCards(finished)),
        section('Maintenance', [
          if (repairs.isEmpty) empty('No maintenance recorded.'),
          for (final item in repairs)
            Card(
                child: ListTile(
                    title: Text(
                        '${item["issue"] ?? item["notes"] ?? "Maintenance"}'),
                    subtitle:
                        Text(displayDate(item['at'] ?? item['performed_at']))))
        ])
      ];
    }
    return [
      if (evaluator) ...checkerHome(),
      if (unread > 0)
        Card(
            child: ListTile(
                leading: const Icon(Icons.notifications_none),
                title: Text(
                    '$unread unread ${unread == 1 ? "update" : "updates"}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: showInbox)),
      if (!evaluator) ...[
        if (openAlerts.isNotEmpty)
          section('Needs attention',
              [for (final alert in openAlerts.take(2)) alertCard(alert)]),
        if (openAlerts.length > 2)
          TextButton(
              onPressed: () => setState(() => tab = 2),
              child: Text('View all ${openAlerts.length} alerts')),
        section(
            'Your chamber',
            data['devices']!.isEmpty
                ? [noChamber()]
                : [
                    for (final device in data['devices']!)
                      ChamberCard(
                          device: device,
                          trays: {
                            for (final b in active)
                              if (canWrite &&
                                  b['details']?['tray'] is int &&
                                  (b['details']?['deviceId'] == device['id'] ||
                                      (b['details']?['deviceId'] == null &&
                                          data['devices']!.length == 1)))
                                b['details']['tray'] as int: b
                          },
                          reading: readingFor(device),
                          sourceUnavailable: sensorUnavailable,
                          onTap: () => showDeviceSnapshot(device))
                  ]),
        if (schedules.isNotEmpty) ...rinsePlans(schedules),
        if (active.isNotEmpty)
          section('On your next round', batchCards(active.take(3).toList()))
        else if (data['devices']!.isNotEmpty)
          TextButton.icon(
              onPressed: () => setState(() => tab = 1),
              icon: const Icon(Icons.layers_outlined),
              label: const Text('View trays')),
        if (active.length > 3)
          TextButton(
              onPressed: () => setState(() => tab = 1),
              child: const Text('See all batches')),
      ]
    ];
  }

  List<Widget> rinsePlans(List<Record> schedules) => [
        section('Watering', [
          if (unavailable.contains('irrigation schedules'))
            const Text(
                'Schedules could not be refreshed. Any plan shown below may be outdated.'),
          if (schedules.isEmpty)
            const Text('No upcoming plan available.')
          else
            Card(
                child: ListTile(
                    leading: const Icon(Icons.water_drop_outlined,
                        color: FieldColors.water),
                    title: Text(deviceName(schedules.first['device_id'])),
                    subtitle: Text(
                        '${displayDate(schedules.first['next_run_at'])} · ${schedules.first['duration_seconds']} seconds'))),
          if (schedules.isNotEmpty) const SizedBox(height: 6),
          if (schedules.isNotEmpty)
            const Text(
                'Local phone time. A saved plan does not confirm pump execution.',
                style: TextStyle(fontSize: 12, color: FieldColors.muted)),
        ]),
      ];

  Widget alertCard(Record alert) => Card(
      color: alert['status'] == 'resolved'
          ? Colors.white
          : alert['severity'] == 'critical'
              ? const Color(0xffffefef)
              : const Color(0xfffffae9),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        leading: Icon(
            alert['severity'] == 'critical'
                ? Icons.error_outline
                : Icons.notifications_outlined,
            color: alert['severity'] == 'critical'
                ? FieldColors.danger
                : FieldColors.amber),
        title: Text('${alert['title']}',
            style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text(
            '${alert['device_id'] == null ? batchName(alert['batch_id']) : deviceName(alert['device_id'])} · ${alert['severity']}\n${alert['status']} · ${displayDate(alert['created_at'])}'),
        isThreeLine: true,
        trailing: const Icon(Icons.chevron_right),
        onTap: () => showAlert(alert),
      ));

  List<Widget> batchCards(List<Record> records) {
    if (records.isEmpty) {
      return [
        empty(batchSearch.isNotEmpty
            ? 'No matches. Try another code, seed or stage.'
            : evaluator
                ? 'No shared batches in this view.'
                : 'No batches in this view.')
      ];
    }
    return [
      for (final batch in records)
        Card(
            margin: const EdgeInsets.only(bottom: 10),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
                onTap: () => showBatch(batch),
                child: Padding(
                    padding: const EdgeInsets.all(13),
                    child: Row(children: [
                      ClipRRect(
                          borderRadius: BorderRadius.circular(13),
                          child: Image.asset(
                              'assets/${batch['stage'] == 'soaking' ? 'sprouts-early-day1' : batch['status'] == 'archived' ? 'sprouts-harvest-bowl' : 'sprouts-growing-day3'}.jpg',
                              frameBuilder: cropPhoto,
                              cacheWidth: 160,
                              width: 56,
                              height: 62,
                              fit: BoxFit.cover,
                              excludeFromSemantics: true)),
                      const SizedBox(width: 12),
                      Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                            Text('${batch['code']}',
                                style: const TextStyle(
                                    fontSize: 16, fontWeight: FontWeight.w800)),
                            Text(batchInfo(batch),
                                style: const TextStyle(
                                    fontSize: 13, color: FieldColors.muted)),
                            if (checkFor(batch) != null)
                              FieldTag(checkFor(batch)!['status'] == 'pending'
                                  ? 'Requested'
                                  : 'Checking')
                            else if (batch['target_harvest_at'] != null)
                              Text(
                                  'Harvest ${displayDate(batch['target_harvest_at'])}',
                                  style: const TextStyle(
                                      fontSize: 12, color: FieldColors.muted))
                            else if (batch['started_at'] != null)
                              Text(
                                  'Started ${displayDate(batch['started_at'])}',
                                  style: const TextStyle(
                                      fontSize: 12, color: FieldColors.muted))
                          ])),
                      const Icon(Icons.chevron_right,
                          color: FieldColors.muted, size: 19)
                    ]))))
    ];
  }

  Widget trayTile(int tray) {
    final batch = batches
        .where((r) =>
            r['status'] == 'active' && '${r["details"]?["tray"]}' == '$tray')
        .firstOrNull;
    final ready = ['ready', 'ready_to_harvest'].contains(batch?['stage']);
    final start = DateTime.tryParse('${batch?["started_at"]}');
    final target = DateTime.tryParse('${batch?["target_harvest_at"]}');
    final active = batch != null;
    final hasDates = start != null && target != null && target.isAfter(start);
    final fraction = hasDates
        ? (DateTime.now().difference(start).inSeconds /
                target.difference(start).inSeconds)
            .clamp(0.0, 1.0)
        : null;
    final stale = data['devices']!.isEmpty ||
        !canWrite ||
        unavailable.any((name) =>
            ['workspace', 'batches', 'workflow history'].contains(name));
    return Expanded(
        child: Card(
            margin: const EdgeInsets.symmetric(horizontal: 3),
            color: ready ? const Color(0xfffffae9) : Colors.white,
            child: InkWell(
                borderRadius: BorderRadius.circular(24),
                onTap: active ? () => showBatch(batch) : null,
                child: Padding(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 10, vertical: 13),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Tray $tray',
                              style: const TextStyle(
                                  fontSize: 12, color: FieldColors.muted)),
                          Text(
                              active
                                  ? '${batch["stage"] ?? "Active"}'
                                  : stale
                                      ? 'Not linked'
                                      : 'Empty',
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                  fontWeight: FontWeight.w800, fontSize: 13)),
                          const SizedBox(height: 9),
                          LinearProgressIndicator(
                              value: fraction ?? 0,
                              color: ready ? Colors.orange : FieldColors.forest,
                              borderRadius: BorderRadius.circular(5)),
                          const SizedBox(height: 4),
                          Text(
                              active && hasDates
                                  ? 'Day ${DateTime.now().difference(start).inDays.clamp(0, 9999) + 1}'
                                  : active
                                      ? 'Active'
                                      : '—',
                              style: const TextStyle(fontSize: 11))
                        ])))));
  }

  List<Widget> batchList() {
    if (evaluator && checkTab != 2) return requestPanel();
    final sections = segments(['Trays', 'Quality checks', 'Watering'],
        traySection, (i) => setState(() => traySection = i));
    if (operator && traySection == 2) return [sections, ...rinsePlans(plans)];
    if (operator && traySection == 1) {
      final requested = batches.where((b) => checkFor(b) != null).toList();
      final remaining = batches
          .where((b) => b['status'] == 'active' && checkFor(b) == null)
          .toList();
      return [
        sections,
        section('Quality checks', [
          if (!canWrite)
            const Text('Refresh to check the request status.')
          else if (requested.isEmpty)
            empty('No checks in progress.')
          else
            ...batchCards(requested)
        ]),
        if (remaining.isNotEmpty)
          section('Select a batch to review eligibility', batchCards(remaining))
      ];
    }
    final query = batchSearch.trim().toLowerCase();
    final filtered = batches
        .where((batch) =>
            (batchFilter == 'All' ||
                batch['status'] == batchFilter.toLowerCase()) &&
            ['code', 'seed_type', 'stage', 'owner_id']
                .any((key) => '${batch[key]}'.toLowerCase().contains(query)))
        .toList();
    return [
      if (evaluator) ...requestPanel(),
      if (operator) ...[
        sections,
        const SizedBox(height: 14),
        if (data['devices']!.isEmpty)
          noChamber()
        else ...[
          Row(children: [for (int i = 1; i <= 3; i++) trayTile(i)]),
          const SizedBox(height: 12),
          if (batches.any(
              (b) => b['status'] == 'active' && b['details']?['tray'] == null))
            empty(
                'A saved batch has no tray assignment. Open the batch to review its records.'),
          const SizedBox(height: 8),
          if (source.workflowEnabled)
            FilledButton.icon(
                onPressed:
                    !canWrite || busy || sensorUnavailable ? null : startBatch,
                icon: const Icon(Icons.add),
                label: const Text('Start a batch'))
        ],
        const SizedBox(height: 16)
      ],
      Text(evaluator ? 'Shared batches' : 'Batches',
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      const SizedBox(height: 10),
      TextField(
          key: const ValueKey('batch-search'),
          controller: batchInput,
          textInputAction: TextInputAction.search,
          decoration: const InputDecoration(
              labelText: 'Search batches',
              hintText: 'Code, seed, stage or operator number',
              prefixIcon: Icon(Icons.search)),
          onChanged: (value) => setState(() {
                batchSearch = value;
                batchLimit = 20;
              })),
      const SizedBox(height: 12),
      Wrap(spacing: 8, children: [
        for (final filter in ['Active', 'Archived', 'All'])
          ChoiceChip(
              label: Text(filter),
              selected: batchFilter == filter,
              onSelected: (_) => setState(() {
                    batchFilter = filter;
                    batchLimit = 20;
                  }))
      ]),
      const SizedBox(height: 12),
      Text(
          '${filtered.length} matching ${filtered.length == 1 ? "batch" : "batches"}',
          style: const TextStyle(fontSize: 12, color: FieldColors.muted)),
      const SizedBox(height: 8),
      ...batchCards(filtered.take(batchLimit).toList()),
      if (filtered.length > batchLimit)
        TextButton(
            onPressed: () => setState(() => batchLimit += 20),
            child: const Text('Show more batches')),
    ];
  }

  List<Widget> alertList() {
    final filtered = alerts
        .where((a) =>
            alertFilter == 'All' ||
            (alertFilter == 'Resolved'
                ? a['status'] == 'resolved'
                : a['status'] != 'resolved'))
        .toList();
    final panel =
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 16),
      const Text('Alerts',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      Wrap(spacing: 8, children: [
        for (final filter in ['Open', 'Resolved', 'All'])
          ChoiceChip(
              label: Text(filter),
              selected: alertFilter == filter,
              onSelected: (_) => setState(() {
                    alertFilter = filter;
                    alertLimit = 10;
                  }))
      ]),
      const SizedBox(height: 12),
      if (filtered.isEmpty)
        empty(unavailable.contains('alerts')
            ? 'Could not load alerts. Pull down to refresh.'
            : alertFilter == 'Open'
                ? 'No open alerts.'
                : alertFilter == 'Resolved'
                    ? 'No resolved alerts.'
                    : 'No alerts recorded.')
      else
        ...filtered.take(alertLimit).map(alertCard),
      if (filtered.length > alertLimit)
        TextButton(
            onPressed: () => setState(() => alertLimit += 10),
            child:
                Text('Show more (${filtered.length - alertLimit} remaining)')),
    ]);
    final devices = data['devices']!;
    if (devices.isEmpty) return [noChamber(), panel];
    return [
      for (final device in devices)
        ChamberCard(
            showConditions: true,
            device: device,
            between: device == devices.first ? panel : null,
            reading: readingFor(device),
            sourceUnavailable: sensorUnavailable,
            onTap: () => showDeviceSnapshot(device))
    ];
  }

  Widget noChamber() {
    final failed =
        unavailable.contains('devices') || unavailable.contains('workspace');
    return Card(
        margin: EdgeInsets.zero,
        child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(children: [
                    const CircleAvatar(
                        radius: 21,
                        backgroundColor: FieldColors.mint,
                        child: Icon(Icons.sensors_off,
                            color: FieldColors.forest, size: 22)),
                    const SizedBox(width: 12),
                    Expanded(
                        child: Text(
                            failed
                                ? 'Chamber status unavailable'
                                : evaluator
                                    ? 'No shared chamber'
                                    : 'No chamber linked',
                            style: const TextStyle(
                                fontSize: 16, fontWeight: FontWeight.w800)))
                  ]),
                  const SizedBox(height: 10),
                  Text(
                      failed
                          ? 'Check your connection and try again.'
                          : evaluator
                              ? 'Ask your grower to share chamber access. You can still review shared batches.'
                              : 'Ask your administrator to link the chamber serial number to your account. Existing batches are still available.',
                      style: const TextStyle(
                          fontSize: 14, height: 1.4, color: FieldColors.muted)),
                  const SizedBox(height: 8),
                  Wrap(spacing: 12, children: [
                    if (!failed && operator)
                      TextButton(
                          onPressed: () => setState(() => tab = 3),
                          child: const Text('View registration')),
                    TextButton.icon(
                        onPressed: refreshing ? null : refresh,
                        icon: const Icon(Icons.refresh, size: 17),
                        label: const Text('Check again'))
                  ])
                ])));
  }

  Widget bell({bool dark = false}) => IconButton(
      tooltip: 'Notifications',
      onPressed: showInbox,
      icon: Badge(
          isLabelVisible: badge > 0,
          label: Text('$badge'),
          child: Icon(Icons.notifications_outlined,
              color: dark ? Colors.white : FieldColors.ink, size: 22)));

  Future<void> showInbox() async {
    final open = alerts.where((a) => a['status'] != 'resolved').toList();
    await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (sheet) => SafeArea(
            child: FractionallySizedBox(
                heightFactor: .76,
                child: ListView(
                    padding: const EdgeInsets.fromLTRB(18, 0, 18, 24),
                    children: [
                      Text('Notifications',
                          style: Theme.of(context).textTheme.titleLarge),
                      const SizedBox(height: 14),
                      if (workflowPending)
                        const LinearProgressIndicator()
                      else if (!canWrite)
                        empty(
                            'Updates unavailable. Pull down on the workspace to retry.')
                      else if (notices.isEmpty && open.isEmpty)
                        empty('No notifications yet.'),
                      for (final alert in open.take(5))
                        ListTile(
                            leading: const Icon(Icons.warning_amber,
                                color: FieldColors.amber),
                            title: Text('${alert['title']}'),
                            subtitle: Text(displayDate(alert['created_at'])),
                            onTap: () {
                              Navigator.pop(sheet);
                              unawaited(showAlert(alert));
                            }),
                      if (open.length > 5)
                        TextButton(
                            onPressed: () {
                              Navigator.pop(sheet);
                              setState(() {
                                tab = 2;
                                alertFilter = 'Open';
                              });
                            },
                            child: const Text('All open alerts')),
                      for (final n in notices)
                        Card(
                            child: ListTile(
                                title: Text('${n['title']}'),
                                subtitle: Text(
                                    '${n['body']}\n${displayDate(n['at'])}'),
                                trailing: (n['readBy'] as List?)?.contains(
                                            '${widget.profile['id']}') ==
                                        true
                                    ? null
                                    : IconButton(
                                        tooltip: 'Mark read',
                                        icon: const Icon(Icons.done),
                                        onPressed: busy || !canWrite
                                            ? null
                                            : () {
                                                Navigator.pop(sheet);
                                                unawaited(execute(
                                                    'markNotices',
                                                    [
                                                      [n['id']]
                                                    ],
                                                    'Marked as read.'));
                                              })))
                    ]))));
  }

  Future<void> showRatings() async {
    if (evaluator) {
      openChecks('completed');
      return;
    }
    final completed = ratings;
    await showModalBottomSheet<void>(
        context: context,
        useSafeArea: true,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (sheet) => SafeArea(
            child: FractionallySizedBox(
                heightFactor: .68,
                child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
                    children: [
                      Text('Quality ratings',
                          style: Theme.of(context).textTheme.titleLarge),
                      if (completed.isEmpty)
                        empty(
                            'Completed checks on your batches will appear here.'),
                      ...completed.map(ratingRow)
                    ]))));
  }

  Future<void> requestPasswordReset() async {
    final address = client.auth.currentUser?.email;
    if (address == null || busy) return;
    final ok = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
                title: const Text('Reset password?'),
                content: Text('Send a password reset link to $address?'),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(dialog, false),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.pop(dialog, true),
                      child: const Text('Send email'))
                ]));
    if (!mounted || ok != true) return;
    setState(() => busy = true);
    try {
      await client.auth
          .resetPasswordForEmail(address, redirectTo: authCallbackUrl());
      toast('Check your email to continue.');
    } catch (e) {
      toast(readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  List<Widget> account() => [
        StaffIdentity(
            profile: widget.profile,
            initials: initials,
            applications: data['workflow_applications'] ?? [],
            ratings: ratings,
            pending: workflowPending,
            available: canWrite,
            onRatings: showRatings,
            onEdit: () => Navigator.push(
                context,
                MaterialPageRoute<void>(
                    builder: (_) => ProfileForm(
                        editing: true,
                        profile: widget.profile,
                        onSaved: (profile) {
                          widget.onProfile(profile);
                          Navigator.pop(context);
                        })))),
        section('Notifications', [
          Card(
              margin: EdgeInsets.zero,
              child: Column(children: [
                NotificationSettings(
                    userId: widget.profile['id'],
                    preferences: notificationPreferences,
                    available: !unavailable.any((name) => [
                          'workspace',
                          'notification preferences'
                        ].contains(name)),
                    onRetry: refresh,
                    onSave: source.savePreferences,
                    onChanged: (preferences) =>
                        setState(() => notificationPreferences = preferences)),
                const Divider(height: 1),
                ListTile(
                    leading: const Icon(Icons.notifications_none),
                    title: const Text('Inbox'),
                    subtitle: Text('$unread unread updates'),
                    onTap: showInbox,
                    trailing: const Icon(Icons.chevron_right))
              ]))
        ]),
        const SizedBox(height: 18),
        Card(
            margin: EdgeInsets.zero,
            child: Column(children: [
              ListTile(
                  leading: const Icon(Icons.lock_outline),
                  title: const Text('Reset password'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: busy ? null : requestPasswordReset),
              const Divider(height: 1),
              ExpansionTile(
                  key: const PageStorageKey('field-account-help'),
                  leading: const Icon(Icons.help_outline),
                  title: const Text('Help & app details'),
                  childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  children: [
                    Text(rolePurpose),
                    const SizedBox(height: 10),
                    const Text(
                        'Pull down to refresh. Badges appear in the app only. A connection is required to save changes.'),
                    const SizedBox(height: 10),
                    const Text(
                        'Use the web portal for access approvals and exports.')
                  ])
            ])),
        const SizedBox(height: 24),
        OutlinedButton.icon(
            onPressed: signOut,
            icon: const Icon(Icons.logout),
            label: const Text('Sign out')),
      ];

  List<Widget> workspaceTools() => [
        IconButton(
            tooltip: 'Search workspace',
            onPressed: searchWorkspace,
            icon: const Icon(Icons.search)),
        IconButton(
            tooltip: 'Scan label',
            onPressed: loading ? null : scanWorkspace,
            icon: const Icon(Icons.qr_code_scanner)),
        IconButton(
            tooltip: 'Refresh workspace',
            onPressed: refreshing ? null : refresh,
            icon: const Icon(Icons.refresh))
      ];

  @override
  Widget build(BuildContext context) {
    final content = loading
        ? <Widget>[]
        : switch (tab) {
            0 => home(),
            1 => batchList(),
            2 => alertList(),
            _ => account()
          };
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return Scaffold(
      appBar: tab == 0
          ? null
          : AppBar(
              title: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                        [
                          'SproutSync',
                          evaluator ? 'Check requests' : 'Trays',
                          evaluator ? 'Conditions' : 'Machine',
                          'Account'
                        ][tab],
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontFamily: 'Figtree',
                            fontSize: 18,
                            fontWeight: FontWeight.w800)),
                  ]),
              actions: [
                  if (tab == 1)
                    IconButton(
                        tooltip: 'Scan label',
                        onPressed: loading ? null : scanWorkspace,
                        icon: const Icon(Icons.qr_code_scanner)),
                  if (tab == 2)
                    IconButton(
                        tooltip: 'Refresh workspace',
                        onPressed: refreshing ? null : refresh,
                        icon: const Icon(Icons.refresh)),
                  bell()
                ]),
      body: SafeArea(
          child: loading
              ? const FieldLoading()
              : Column(children: [
                  if (tab == 0 && MediaQuery.sizeOf(context).height >= 510)
                    overviewHeader(),
                  if (refreshing) const LinearProgressIndicator(minHeight: 2),
                  Expanded(
                      child: AnimatedSwitcher(
                          duration:
                              Duration(milliseconds: reduceMotion ? 0 : 130),
                          transitionBuilder: (child, animation) =>
                              RepaintBoundary(
                                  child: FadeTransition(
                                      opacity: animation, child: child)),
                          child: RefreshIndicator(
                              key: ValueKey(tab),
                              onRefresh: refresh,
                              child: ListView(
                                  key: PageStorageKey(
                                      'field-tab-$tab-${tab == 1 ? (evaluator ? checkTab : traySection) : 0}'),
                                  keyboardDismissBehavior:
                                      ScrollViewKeyboardDismissBehavior.onDrag,
                                  physics:
                                      const AlwaysScrollableScrollPhysics(),
                                  padding: EdgeInsets.fromLTRB(
                                      16, tab == 0 ? 0 : 10, 16, 26),
                                  children: [
                                    if (tab == 0 &&
                                        MediaQuery.sizeOf(context).height < 510)
                                      overviewHeader(),
                                    if (tab == 0)
                                      Row(children: [
                                        Expanded(
                                            child: Text(
                                                lastSync == null
                                                    ? 'Sync pending'
                                                    : 'Synced · ${readingAge(lastSync!.toIso8601String(), DateTime.now())}',
                                                style: const TextStyle(
                                                    fontSize: 11,
                                                    color: FieldColors.muted))),
                                        ...workspaceTools()
                                      ]),
                                    if (error != null)
                                      FieldNotice(
                                          title: lastSync == null
                                              ? 'Workspace partly unavailable'
                                              : 'Showing last available records',
                                          message:
                                              '$error ${lastSync == null ? 'Unavailable sources may be empty.' : 'Last complete sync: ${displayDate(lastSync!.toIso8601String())}. Some records may be outdated.'}',
                                          warning: true,
                                          onRetry: refreshing ? null : refresh)
                                    else if (workflowPending)
                                      const Padding(
                                          padding: EdgeInsets.only(bottom: 8),
                                          child: Text(
                                              'Connecting to the workspace…',
                                              style: TextStyle(
                                                  fontSize: 12,
                                                  color: FieldColors.muted))),
                                    if (!source.workflowEnabled && tab == 3)
                                      const FieldNotice(
                                          title: 'Read-only workspace',
                                          message:
                                              'This build has no HTTPS workspace server. Open the website to update records.'),
                                    ...content,
                                  ])))),
                ])),
      bottomNavigationBar: FieldNav(
          index: tab,
          onPick: (i) => setState(() {
                tab = i;
                if (i == 1) {
                  checkTab = 0;
                  queueFilter = null;
                }
              }),
          badge: badge,
          items: [
            ('Home', Icons.home_outlined),
            (
              evaluator ? 'Requests' : 'Trays',
              evaluator ? Icons.fact_check_outlined : Icons.layers_outlined
            ),
            (
              evaluator ? 'Conditions' : 'Machine',
              evaluator ? Icons.thermostat_outlined : Icons.memory
            ),
            ('Account', Icons.person_outline)
          ]),
    );
  }
}

/// Describes one validated field in a persisted record editor.
class InputField {
  /// Creates the InputField widget or field definition.
  const InputField(this.key, this.label,
      {this.initial = '',
      this.stars = false,
      this.numeric = false,
      this.required = true,
      this.multiline = false,
      this.options,
      this.maxLength = 120});

  /// The column key, label and initial value.
  final String key, label, initial;

  /// Whether input is required and rendered over multiple lines.
  final bool required, multiline;

  /// Render score buttons instead of a free-form field.
  final bool stars;

  /// Display a decimal keypad for weights.
  final bool numeric;

  /// Available values for a selection field.
  final Map<String, String>? options;

  /// Maximum allowed input length.
  final int maxLength;
}

/// Edits a record with validation and read-only evaluator support.
class RecordEditor extends StatefulWidget {
  /// Creates the RecordEditor widget or field definition.
  const RecordEditor(
      {super.key,
      required this.title,
      required this.fields,
      required this.onSave,
      this.readOnly = false});

  /// The editor title shown above the record.
  final String title;

  /// The validated fields shown by this editor.
  final List<InputField> fields;

  /// Persists valid field values before the editor closes.
  final Future<void> Function(Map<String, String>) onSave;

  /// Disables operational editing for read-only accounts.
  final bool readOnly;
  @override
  State<RecordEditor> createState() => _RecordEditorState();
}

class _RecordEditorState extends State<RecordEditor> {
  final form = GlobalKey<FormState>();
  late final controllers = {
    for (final f in widget.fields) f.key: TextEditingController(text: f.initial)
  };
  bool busy = false;
  String? error;
  @override
  void dispose() {
    for (final c in controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    final scores = widget.fields.where((f) => f.stars);
    if (scores.isNotEmpty) {
      FocusScope.of(context).unfocus();
      var inspected = false;
      final ok = await showDialog<bool>(
          context: context,
          builder: (ctx) => StatefulBuilder(
              builder: (ctx, change) => AlertDialog(
                      scrollable: true,
                      title: const Text('Publish this assessment?'),
                      content: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(widget.title,
                                style: Theme.of(ctx).textTheme.titleMedium),
                            const SizedBox(height: 12),
                            for (final score in scores)
                              Padding(
                                  padding: const EdgeInsets.only(bottom: 8),
                                  child: Row(children: [
                                    Expanded(child: Text(score.label)),
                                    const SizedBox(width: 12),
                                    Text('${controllers[score.key]!.text}/5',
                                        style: const TextStyle(
                                            fontWeight: FontWeight.w800,
                                            color: FieldColors.forest))
                                  ])),
                            const Divider(),
                            CheckboxListTile(
                                contentPadding: EdgeInsets.zero,
                                controlAffinity:
                                    ListTileControlAffinity.leading,
                                value: inspected,
                                onChanged: (v) =>
                                    change(() => inspected = v == true),
                                title: const Text(
                                    'I inspected a physical sample of this batch.')),
                            const Text(
                                'Scores cannot be edited after submission.',
                                style: TextStyle(color: FieldColors.muted)),
                          ]),
                      actions: [
                        TextButton(
                            onPressed: () => Navigator.pop(ctx, false),
                            child: const Text('Review')),
                        FilledButton(
                            onPressed: inspected
                                ? () => Navigator.pop(ctx, true)
                                : null,
                            child: const Text('Publish'))
                      ])));
      if (ok != true || !mounted) return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.onSave(
          {for (final e in controllers.entries) e.key: e.value.text.trim()});
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
      canPop: !busy,
      child: Scaffold(
          appBar: AppBar(title: Text(widget.title)),
          body: SafeArea(
              child: SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: Form(
                      key: form,
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (final f in widget.fields)
                              Padding(
                                  padding: const EdgeInsets.only(bottom: 18),
                                  child: f.stars || f.key == 'rating'
                                      ? FormField<String>(
                                          initialValue:
                                              controllers[f.key]!.text.isEmpty
                                                  ? null
                                                  : controllers[f.key]!.text,
                                          validator: (value) =>
                                              value == null || value.isEmpty
                                                  ? 'Select a rating'
                                                  : null,
                                          builder: (state) => Column(
                                                  crossAxisAlignment:
                                                      CrossAxisAlignment.start,
                                                  children: [
                                                    Text(f.label,
                                                        style: Theme.of(context)
                                                            .textTheme
                                                            .bodySmall),
                                                    const SizedBox(height: 8),
                                                    FieldStars(
                                                        value: int.tryParse(
                                                                state.value ??
                                                                    '') ??
                                                            0,
                                                        onChanged: busy ||
                                                                widget.readOnly
                                                            ? null
                                                            : (rating) {
                                                                controllers[f
                                                                            .key]!
                                                                        .text =
                                                                    '$rating';
                                                                state.didChange(
                                                                    '$rating');
                                                              }),
                                                    const SizedBox(height: 6),
                                                    const Text(
                                                        '1 Poor · 2 Fair · 3 Good · 4 Very good · 5 Excellent',
                                                        style: TextStyle(
                                                            fontSize: 11,
                                                            color: Colors
                                                                .black54)),
                                                    if (state.hasError)
                                                      Padding(
                                                          padding: const EdgeInsets
                                                              .only(top: 6),
                                                          child: Text(
                                                              state.errorText!,
                                                              style: TextStyle(
                                                                  color: Theme.of(
                                                                          context)
                                                                      .colorScheme
                                                                      .error,
                                                                  fontSize:
                                                                      12)))
                                                  ]))
                                      : f.options != null
                                          ? DropdownButtonFormField<String>(
                                              isExpanded: true,
                                              initialValue: controllers[f.key]!.text.isEmpty
                                                  ? null
                                                  : controllers[f.key]!.text,
                                              decoration: InputDecoration(
                                                  labelText: f.label),
                                              items: f.options!.entries
                                                  .map((e) => DropdownMenuItem(
                                                      value: e.key,
                                                      child: Text(e.value)))
                                                  .toList(),
                                              onChanged: busy || widget.readOnly
                                                  ? null
                                                  : (value) =>
                                                      controllers[f.key]!.text = value ?? '',
                                              validator: (value) => f.required && (value == null || value.isEmpty) ? 'Required' : null)
                                          : TextFormField(
                                              keyboardType: f.numeric ? const TextInputType.numberWithOptions(decimal: true) : null,
                                              textInputAction: f.multiline
                                                  ? TextInputAction.newline
                                                  : f == widget.fields.last
                                                      ? TextInputAction.done
                                                      : TextInputAction.next,
                                              controller: controllers[f.key],
                                              enabled: !busy && !widget.readOnly,
                                              maxLines: f.multiline ? 4 : 1,
                                              maxLength: f.multiline ? 2000 : f.maxLength,
                                              decoration: InputDecoration(labelText: f.label, errorMaxLines: 3),
                                              validator: (value) {
                                                final text =
                                                    value?.trim() ?? '';
                                                if (text.isEmpty) {
                                                  return f.required
                                                      ? 'Required'
                                                      : null;
                                                }
                                                if (f.numeric) {
                                                  final weight =
                                                      double.tryParse(text);
                                                  if (weight == null ||
                                                      !weight.isFinite ||
                                                      weight < 0) {
                                                    return 'Enter a non-negative weight in kg.';
                                                  }
                                                  if (f.key == 'kg' &&
                                                      (weight < .5 ||
                                                          weight > 3)) {
                                                    return 'Use a seed weight from 0.5 to 3 kg.';
                                                  }
                                                }
                                                if (f.key == 'observations' &&
                                                    text.length < 10) {
                                                  return 'Describe the sample in at least 10 characters.';
                                                }
                                                return null;
                                              })),
                            if (error != null)
                              Text(error!,
                                  style: TextStyle(
                                      color:
                                          Theme.of(context).colorScheme.error)),
                            if (!widget.readOnly)
                              FilledButton(
                                  onPressed: busy ? null : save,
                                  child: busy
                                      ? const SizedBox(
                                          width: 22,
                                          height: 22,
                                          child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                              color: Colors.white))
                                      : const Text('Save'))
                          ]))))));
}

/// Scans a chamber QR code or accepts its serial number manually.
class DeviceScanner extends StatefulWidget {
  /// Creates the DeviceScanner widget or field definition.
  const DeviceScanner(
      {super.key,
      this.title = 'Scan device QR',
      this.helper = 'Scan the QR code or enter the serial number manually.',
      this.manualLabel = 'Or enter serial number'});

  /// Page title and short instruction shown before the camera.
  final String title, helper, manualLabel;
  @override
  State<DeviceScanner> createState() => _DeviceScannerState();
}

class _DeviceScannerState extends State<DeviceScanner> {
  bool scanned = false;
  final manual = TextEditingController();
  final controller = MobileScannerController();
  @override
  void dispose() {
    manual.dispose();
    controller.dispose();
    super.dispose();
  }

  void complete(String value) {
    if (scanned || value.trim().isEmpty) return;
    scanned = true;
    unawaited(controller.stop());
    Navigator.pop(context, value.trim());
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
          child: ListView(padding: const EdgeInsets.all(24), children: [
        Text(widget.helper, style: Theme.of(context).textTheme.bodyLarge),
        const SizedBox(height: 18),
        SizedBox(
            height: 300,
            child: ClipRRect(
                borderRadius: BorderRadius.circular(24),
                child: MobileScanner(
                    controller: controller,
                    onDetect: (capture) {
                      for (final barcode in capture.barcodes) {
                        if (barcode.rawValue != null) {
                          complete(barcode.rawValue!);
                          break;
                        }
                      }
                    },
                    errorBuilder: (context, error) => const Center(
                        child: Text(
                            'Camera unavailable. Enter the serial number below.'))))),
        const SizedBox(height: 24),
        TextField(
            controller: manual,
            decoration: InputDecoration(labelText: widget.manualLabel)),
        const SizedBox(height: 16),
        FilledButton(
            onPressed: () => complete(manual.text),
            child: const Text('Continue'))
      ])));
}

/// Persists alert delivery preferences for the signed-in account.
class NotificationSettings extends StatefulWidget {
  /// Creates the NotificationSettings widget or field definition.
  const NotificationSettings(
      {super.key,
      required this.userId,
      required this.preferences,
      required this.onSave,
      this.available = true,
      this.onRetry,
      this.onChanged});

  /// Last confirmed settings for the signed-in user.
  final Record preferences;

  /// Persists changes through the authenticated source.
  final Future<Record> Function(Record) onSave;

  /// Whether these preferences were successfully loaded.
  final bool available;

  /// Reloads after a source failure.
  final VoidCallback? onRetry;

  /// Updates the surrounding notification badge after preferences change.
  final ValueChanged<Record>? onChanged;

  /// The database profile owning these preferences.
  final int userId;
  @override
  State<NotificationSettings> createState() => _NotificationSettingsState();
}

class _NotificationSettingsState extends State<NotificationSettings> {
  bool? alerts, harvest;
  bool busy = false;
  String? error;
  @override
  void didUpdateWidget(covariant NotificationSettings oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!busy &&
        (oldWidget.preferences['alerts_enabled'] !=
                widget.preferences['alerts_enabled'] ||
            oldWidget.preferences['harvest_enabled'] !=
                widget.preferences['harvest_enabled'])) {
      alerts = null;
      harvest = null;
    }
  }

  Future<void> save(bool a, bool h) async {
    setState(() => busy = true);
    try {
      await widget.onSave({
        'user_id': widget.userId,
        'alerts_enabled': a,
        'harvest_enabled': h,
      });
      if (mounted) {
        setState(() {
          alerts = a;
          harvest = h;
          error = null;
        });
        widget.onChanged?.call({'alerts_enabled': a, 'harvest_enabled': h});
      }
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        if (!widget.available)
          FieldNotice(
              title: 'Preferences unavailable',
              message: 'Refresh before changing your badge settings.',
              warning: true,
              onRetry: widget.onRetry)
        else ...[
          SwitchListTile(
              title: const Text('Alert badge'),
              value: alerts ?? widget.preferences['alerts_enabled'] == true,
              onChanged: busy
                  ? null
                  : (value) => save(
                      value,
                      harvest ??
                          widget.preferences['harvest_enabled'] == true)),
          SwitchListTile(
              title: const Text('Harvest badge'),
              value: harvest ?? widget.preferences['harvest_enabled'] == true,
              onChanged: busy
                  ? null
                  : (value) => save(
                      alerts ?? widget.preferences['alerts_enabled'] == true,
                      value))
        ],
        if (error != null)
          FieldNotice(
              title: 'Preferences were not saved',
              message: error!,
              warning: true,
              onRetry: widget.onRetry),
      ]);
}
