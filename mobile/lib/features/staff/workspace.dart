part of '../../app/field_app.dart';

/// Authenticated workspace. Each refresh swaps a complete server snapshot.
class Workspace extends StatefulWidget {
  /// The profile has already passed the mobile eligibility check.
  const Workspace({
    super.key,
    required this.profile,
    required this.api,
    required this.onExit,
  });

  /// Approved staff view.
  final Json profile;

  /// Client scoped to the current token lifetime.
  final MobileApi api;

  /// Remove the private navigator on sign out.
  final VoidCallback onExit;
  @override
  State<Workspace> createState() => _WorkState();
}

class _WorkState extends State<Workspace> with WidgetsBindingObserver {
  late _Staff user = _Staff(widget.profile);
  late final repo = _StaffRepository(widget.api, user.grower);
  _Snapshot? snapshot;
  _Snapshot get data => snapshot!;
  bool busy = false, refreshing = false, paused = false, again = false;
  int tab = 0, section = 0, requests = 0;
  String? failure;
  String batchFilter = 'All',
      alertFilter = 'Open',
      queueFilter = 'All',
      search = '';
  Timer? polling;
  int? chamberId;
  _Chamber? get chamber =>
      data.devices.where((d) => d.id == chamberId).firstOrNull ??
      data.devices.firstOrNull;
  List<Json> log = [];
  bool history = false, loadingLog = false;
  int? cursor;
  final query = TextEditingController();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    refresh();
    polling = Timer.periodic(const Duration(seconds: 25), (_) {
      if (!paused &&
          mounted &&
          !refreshing &&
          !busy &&
          ModalRoute.of(context)?.isCurrent == true) {
        refresh(silent: true);
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    paused = state != AppLifecycleState.resumed;
    if (!paused) refresh(silent: true);
  }

  @override
  void dispose() {
    polling?.cancel();
    query.dispose();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void change(VoidCallback body) {
    if (mounted) setState(body);
  }

  void notify(String message) {
    if (mounted) _message(context, message);
  }

  void pick(int next) {
    change(() {
      tab = next;
    });
  }

  Future<void> refresh({bool silent = false}) async {
    if (refreshing) {
      again = true;
      return;
    }
    refreshing = true;
    if (!silent) change(() => failure = null);
    try {
      final result = await repo.load();
      if (!mounted) return;
      change(() {
        snapshot = result;
        failure = null;
      });
      if (history && tab == 0 && user.grower && !silent) await timeline();
    } catch (e) {
      change(() => failure = _error(e));
    } finally {
      refreshing = false;
      if (again && mounted) {
        again = false;
        unawaited(refresh(silent: true));
      }
    }
  }

  Future<void> timeline({bool more = false}) async {
    if (loadingLog) return;
    change(() => loadingLog = true);
    try {
      final result = await repo.history(more ? cursor : null);
      change(() {
        log = [if (more) ...log, ..._rows(result['items'])];
        cursor = result['next_cursor'];
      });
    } catch (e) {
      notify(_error(e));
    } finally {
      change(() => loadingLog = false);
    }
  }

  Future<void> moreBatches() async {
    final current = data;
    try {
      final page = await repo.more(current.batches.length);
      if (!mounted || current != snapshot) return;
      change(
        () => snapshot = _Snapshot({
          ...current.data,
          'batches': [
            ..._rows(current.data['batches']),
            ..._rows(page['batches']),
          ],
          'has_more': page['has_more'],
        }),
      );
    } catch (e) {
      notify(_error(e));
    }
  }

  Future<void> scan() async {
    final code = await _go<String>(
      context,
      const DeviceScanner(
        title: 'Scan a label',
        helper: 'Point the camera at a batch label or enter the code.',
        manualLabel: 'Batch code or chamber serial',
      ),
    );
    if (code == null || !mounted) return;
    final id = labelIdentity(code).toUpperCase();
    if (id.isEmpty) {
      notify('This label is not supported.');
      return;
    }
    final matches = data.batches.where((b) => b.code.toUpperCase() == id);
    final machine = data.devices
        .where((d) => d.raw['serial_number'].toString().toUpperCase() == id)
        .firstOrNull;
    if (machine != null) {
      change(() {
        chamberId = machine.id;
        tab = 2;
      });
      return;
    }
    if (matches.length == 1) {
      openBatch(matches.first.id);
      return;
    }
    notify(
      matches.isEmpty
          ? 'No matching label in the loaded records.'
          : 'Several batches match. Choose the grower in Batches.',
    );
  }

  Future<void> openBatch(int id) async {
    await _go(context, _BatchPage(this, id));
    if (mounted) await refresh(silent: true);
  }

  Future<void> openCheck(_Check check) async {
    await _go(context, _CheckPage(this, check));
    if (mounted) await refresh(silent: true);
  }

  Future<Json> write(String name, List<Object?> args) async {
    if (busy || failure != null) {
      throw const ApiFailure('WAIT', 'Refresh the workspace before saving.');
    }
    change(() => busy = true);
    try {
      final result = await repo.act(name, args);
      if (mounted) unawaited(refresh(silent: true));
      return result;
    } finally {
      change(() => busy = false);
    }
  }

  Widget bell({bool dark = false}) {
    final count = data.data['unread_count'] as int? ?? 0;
    return IconButton.filledTonal(
      tooltip: 'Inbox, $count unread',
      style: IconButton.styleFrom(
        minimumSize: const Size.square(48),
        backgroundColor: dark ? Colors.white12 : Colors.white,
      ),
      onPressed: inbox,
      icon: Badge.count(
        count: count,
        isLabelVisible: count > 0,
        child: Icon(
          Icons.notifications_outlined,
          color: dark ? Colors.white : FieldColors.ink,
        ),
      ),
    );
  }

  Widget header() {
    final hour = DateTime.now().hour;
    final period = hour < 12
        ? 'morning'
        : hour < 18
        ? 'afternoon'
        : 'evening';
    return _hero(
      user.grower ? 'Your chamber today' : 'Quality checks',
      user.grower
          ? [
              _pillTabs(['Today', 'History'], history ? 1 : 0, (v) {
                change(() => history = v == 1);
                if (history) timeline();
              }, dark: true),
            ]
          : [
              _stats(
                context,
                [
                  (_value(data.data['new']), 'New'),
                  (_value(data.data['checking']), 'Checking'),
                  (_value(data.data['rated_30d']), 'Rated · 30 days'),
                ],
                onSelect: (index) => change(() {
                  requests = index == 2 ? 1 : 0;
                  queueFilter = ['New', 'Checking', 'All'][index];
                  tab = 1;
                }),
              ),
            ],
      kicker: 'Good $period, ${user.name.split(" ").first}',
      actions: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          bell(dark: true),
          IconButton(
            tooltip: 'My account',
            onPressed: () => pick(3),
            icon: CircleAvatar(
              backgroundColor: FieldColors.lime,
              child: Text(
                user.initials,
                style: const TextStyle(
                  fontSize: 14,
                  color: FieldColors.ink,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tabs = [
      ('Home', Icons.home_outlined),
      user.grower
          ? ('Trays', Icons.layers_outlined)
          : ('Requests', Icons.fact_check_outlined),
      user.grower
          ? ('Machine', Icons.memory)
          : ('Conditions', Icons.thermostat),
      ('Account', Icons.person_outline),
    ];
    final retry = _hint(
      failure ?? 'Could not connect.',
      warn: true,
      action: TextButton(onPressed: refresh, child: const Text('Try again')),
    );
    if (snapshot == null) {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: failure == null
                ? _busy()
                : ListView(
                    shrinkWrap: true,
                    padding: _pad,
                    children: [
                      retry,
                      TextButton(
                        onPressed: widget.onExit,
                        child: const Text('Sign out'),
                      ),
                    ],
                  ),
          ),
        ),
      );
    }
    final body = switch (tab) {
      0 => user.grower ? growerHome() : checkerHome(),
      1 => user.grower ? trays() : requestsTab(),
      2 => machineTab(),
      _ => account(),
    };
    return Scaffold(
      appBar: tab == 0
          ? null
          : AppBar(
              automaticallyImplyLeading: false,
              title: Text(tabs[tab].$1, style: _bold),
              actions: [
                if (tab != 3)
                  IconButton(
                    tooltip: 'Scan label',
                    onPressed: scan,
                    icon: const Icon(Icons.qr_code_scanner),
                  ),
                bell(),
                const SizedBox(width: 12),
              ],
            ),
      bottomNavigationBar: _nav(
        context,
        tabs,
        tab,
        pick,
        unread: (data.data['unread_count'] ?? 0) > 0,
      ),
      body: RefreshIndicator(
        onRefresh: refresh,
        child: ListView.builder(
          key: PageStorageKey('${user.id}-$tab-$history'),
          padding: EdgeInsets.zero,
          physics: const AlwaysScrollableScrollPhysics(),
          itemCount: body.length + 2,
          itemBuilder: (c, i) {
            if (i == 0) {
              return Column(
                children: [
                  if (tab == 0) header(),
                  if (failure != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: retry,
                    ),
                  if (busy) const LinearProgressIndicator(),
                ],
              );
            }
            if (i > body.length) return const SizedBox(height: 30);
            return Padding(
              padding: EdgeInsets.fromLTRB(16, i == 1 ? 12 : 0, 16, 4),
              child: body[i - 1],
            );
          },
        ),
      ),
    );
  }
}

Widget _stats(
  BuildContext c,
  List<(String, String)> values, {
  ValueChanged<int>? onSelect,
}) {
  final vertical = MediaQuery.textScalerOf(c).scale(14) > 20;
  final tiles = [
    for (final (index, pair) in values.indexed)
      Material(
        color: Colors.white10,
        borderRadius: BorderRadius.circular(16),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onSelect == null ? null : () => onSelect(index),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 12),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  pair.$1,
                  style: _mono.copyWith(color: Colors.white, fontSize: 20),
                ),
                Text(
                  pair.$2,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: FieldColors.pale,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
  ];
  if (vertical) {
    return Column(
      children: [
        for (final tile in tiles)
          Padding(padding: const EdgeInsets.only(bottom: 4), child: tile),
      ],
    );
  }
  return IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, t) in tiles.indexed) ...[
          if (i != 0)
            onSelect != null
                ? const Icon(
                    Icons.arrow_forward,
                    size: 16,
                    color: FieldColors.lime,
                  )
                : const SizedBox(width: 6),
          Expanded(child: t),
        ],
      ],
    ),
  );
}

typedef _FormBody = List<Widget> Function(StateSetter update);
Future<bool> _sheet(
  BuildContext context,
  String title,
  _FormBody fields,
  Future<void> Function() save, {
  String submit = 'Save',
}) async {
  bool busy = false;
  String? problem;
  return await showModalBottomSheet<bool>(
        context: context,
        useSafeArea: true,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (c) => StatefulBuilder(
          builder: (ctx, update) => Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.viewInsetsOf(ctx).bottom,
            ),
            child: SafeArea(
              child: SingleChildScrollView(
                padding: _pad,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(title, style: _title),
                    _gap,
                    ...fields(update),
                    if (problem != null) _hint(problem!, warn: true),
                    _gap,
                    FilledButton(
                      onPressed: busy
                          ? null
                          : () async {
                              update(() {
                                busy = true;
                                problem = null;
                              });
                              try {
                                await save();
                                if (ctx.mounted) Navigator.pop(ctx, true);
                              } catch (e) {
                                if (ctx.mounted) {
                                  update(() {
                                    busy = false;
                                    problem = e is String ? e : _error(e);
                                  });
                                }
                              }
                            },
                      child: Text(busy ? 'Saving…' : submit),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ) ??
      false;
}

Widget _input(
  String label,
  ValueChanged<String> changed, {
  String initial = '',
  int length = 120,
  bool number = false,
  int lines = 1,
}) => Padding(
  padding: const EdgeInsets.only(top: 8),
  child: TextFormField(
    initialValue: initial,
    onChanged: changed,
    keyboardType: number
        ? const TextInputType.numberWithOptions(decimal: true)
        : null,
    maxLength: length,
    minLines: lines,
    maxLines: lines,
    decoration: InputDecoration(labelText: label),
  ),
);
Widget _choose(
  String label,
  String value,
  Map<String, String> options,
  ValueChanged<String> change,
) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 8),
  child: DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final e in options.entries)
        DropdownMenuItem(
          value: e.key,
          child: Text(e.value, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (v) {
      if (v != null) change(v);
    },
  ),
);
