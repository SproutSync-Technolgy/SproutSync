part of '../../app/field_app.dart';

extension _GrowerHome on _WorkState {
  Widget chooseChamber() => _choose('Chamber', '${chamber!.id}', {
    for (final d in data.devices)
      '${d.id}': '${d.name} · ${d.raw["serial_number"]}',
  }, (v) => change(() => chamberId = int.parse(v)));
  Widget noDevice() => _hint(
    user.grower
        ? 'No chamber assigned. Your administrator can link the serial number on your machine. Existing batches remain available in Trays.'
        : 'No chamber has been shared. Ask the grower to grant access.',
    icon: Icons.link_off,
  );
  List<Widget> growerHome() {
    if (history) {
      return [
        _section('Activity history'),
        const Text('Saved activity is read-only.', style: _small),
        if (log.isEmpty && !loadingLog) _hint('No activity has been recorded.'),
        for (final row in log)
          Card(
            child: ListTile(
              leading: const Icon(Icons.history),
              title: Text(_titleCase(row['action'])),
              subtitle: Text('${_value(row["resource"])}\n${_date(row["at"])}'),
            ),
          ),
        if (loadingLog)
          _busy()
        else if (cursor != null)
          OutlinedButton(
            onPressed: () => timeline(more: true),
            child: const Text('Load earlier activity'),
          ),
      ];
    }
    final device = chamber;
    final open = data.alerts.where((a) => a['status'] != 'resolved');
    final ready = data.batches.where((b) => b.active && b.stage == 'ready');
    return [
      if (open.isNotEmpty) alertCard(open.first),
      if (ready.isNotEmpty)
        _hint(
          '${ready.first.code} is ready for harvest.',
          action: TextButton(
            onPressed: () => openBatch(ready.first.id),
            child: const Text('Review batch'),
          ),
        ),
      if (device == null) ...[
        noDevice(),
        _section('Your active batches'),
        for (final b in data.batches.where((b) => b.active).take(4))
          batchTile(b),
      ] else ...[
        if (data.devices.length > 1) chooseChamber(),
        _card([
          Text(device.name, style: _title),
          Text(_value(device.raw['serial_number']), style: _mono),
          _gap,
          freshness(device),
          _gap,
          for (final item in [
            ('Clean water', 'water_level_percent'),
            ('Used water', 'wastewater_level_percent'),
          ])
            tank(item.$1, device.latest[item.$2]),
          const Divider(),
          for (int i = 1; i <= 3; i++) slot(i),
        ]),
        ...watering(),
        _section(
          'Conditions inside',
          trailing: TextButton(
            onPressed: () => pick(2),
            child: const Text('Details →'),
          ),
        ),
        readings(device, compact: true),
        _link(
          'Machine health',
          Icons.memory,
          () => pick(2),
          desc: '${open.length} unresolved alerts',
        ),
      ],
    ];
  }

  Widget tank(String name, dynamic v) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('$name  ·  ${_metric(v, "%")}', style: _small),
        const SizedBox(height: 5),
        if (v is num && v >= 0 && v <= 100)
          LinearProgressIndicator(
            value: v / 100,
            minHeight: 8,
            borderRadius: BorderRadius.circular(10),
            color: FieldColors.water,
            backgroundColor: FieldColors.track,
          ),
      ],
    ),
  );
  List<Widget> watering({bool log = false}) {
    final d = chamber;
    if (d == null) return [noDevice()];
    final water = _rows(
      data.data['watering'],
    ).where((v) => v['device_id'] == d.id).toList();
    final plan = _rows(
      data.data['schedules'],
    ).where((v) => v['device_id'] == d.id).firstOrNull;
    return [
      _section('Watering'),
      _card([
        Text(
          plan == null
              ? 'No upcoming schedule'
              : 'Next plan · ${_date(plan["next_run_at"])}',
          style: _bold,
        ),
        _gap,
        _WaterControls(
          d,
          repo,
          user.data['config']?['water_now_enabled'] == true,
        ),
      ]),
      _section('Water used · 7 days'),
      _week(water),
      if (log) ...[
        _section('Recorded waterings'),
        if (water.isEmpty) _hint('No recent waterings recorded.'),
        for (final v in water)
          _card([
            Text(_date(v['occurred_at'])),
            Text(
              '${v["volume_ml"]} mL · ${v["duration_seconds"]} seconds',
              style: _mono,
            ),
          ]),
      ],
    ];
  }
}

Widget _week(List<Json> events) {
  final now = DateUtils.dateOnly(DateTime.now());
  final days = List.generate(
    7,
    (i) => DateTime(now.year, now.month, now.day - 6 + i),
  );
  final values = days.map((day) {
    final rows = events.where(
      (r) =>
          DateUtils.isSameDay(_time(r['occurred_at']), day) &&
          r['volume_ml'] is num,
    );
    return rows.isEmpty
        ? null
        : rows.fold<double>(
            0,
            (total, r) => total + (r['volume_ml'] as num) / 1000,
          );
  }).toList();
  final recorded = values.whereType<double>();
  if (recorded.isEmpty) {
    return _hint(
      'No measured water use this week. Scheduled runs are shown separately.',
      icon: Icons.water_drop_outlined,
    );
  }
  final top = recorded.fold<double>(.001, (a, b) => a > b ? a : b);
  return _card([
    Text(
      '${recorded.fold<double>(0, (a, b) => a + b).toStringAsFixed(2)} L recorded',
      style: _bold,
    ),
    _gap,
    Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        for (final (i, v) in values.indexed)
          Expanded(
            child: Semantics(
              label:
                  'Day ${days[i].day} · ${v == null ? "no record" : "$v liters"}',
              child: Column(
                children: [
                  if (v == null)
                    const Text('—')
                  else
                    Container(
                      width: 16,
                      height: 4 + v / top * 72,
                      decoration: BoxDecoration(
                        color: FieldColors.forest,
                        borderRadius: BorderRadius.circular(5),
                      ),
                    ),
                  Text('${days[i].day}', style: _small),
                ],
              ),
            ),
          ),
      ],
    ),
    const Text('Day of month · — means no record', style: _small),
  ]);
}

class _WaterControls extends StatefulWidget {
  const _WaterControls(this.device, this.repo, this.enabled);
  final _Chamber device;
  final _StaffRepository repo;
  final bool enabled;
  @override
  State<_WaterControls> createState() => _WaterControlsState();
}

class _WaterControlsState extends State<_WaterControls> {
  String? feedback;
  bool busy = false;
  @override
  void didUpdateWidget(_WaterControls old) {
    super.didUpdateWidget(old);
    if (old.device.id != widget.device.id) feedback = null;
  }

  Future<void> command(String kind) async {
    final d = widget.device;
    if (kind != 'all_off' &&
        !await _confirm(
          context,
          'Water the trays now?',
          '${d.name} · ${d.raw["serial_number"]}\nThis requests a latched ${kind == "pump_on" ? "pump" : "valve"} relay. Stay at the machine with a local stop available. The broker cannot confirm flow.',
          'Confirm supervised start',
        )) {
      return;
    }
    if (!mounted || busy || d.id != widget.device.id) return;
    setState(() {
      busy = true;
      feedback = null;
    });
    try {
      final response = await widget.repo.command(d.id, kind);
      if (mounted && d.id == widget.device.id) {
        setState(
          () => feedback = response['broker_ack'] == true
              ? 'Broker acknowledged. Check the relay and flow locally.'
              : 'No broker confirmation. Check locally.',
        );
      }
    } catch (e) {
      if (mounted) setState(() => feedback = _error(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text(
        'Asked  →  Tanks OK  →  Watering  →  Draining  →  Done',
        style: _small,
      ),
      _gap,
      const Text(
        'Cycle stages require controller confirmation. No verified cycle status.',
        style: _small,
      ),
      _gap,
      if (!widget.enabled)
        const Text(
          'Remote starts are disabled until the equipment is verified.',
          style: _small,
        ),
      if (feedback != null) _hint(feedback!, warn: true),
      if (widget.enabled)
        OutlinedButton(
          onPressed: busy ? null : () => command('valve_on'),
          child: const Text('Open valve'),
        ),
      FilledButton.icon(
        onPressed: busy || !widget.enabled ? null : () => command('pump_on'),
        icon: const Icon(Icons.water_drop_outlined),
        label: const Text('Water now'),
      ),
      OutlinedButton(
        onPressed: busy ? null : () => command('all_off'),
        child: const Text('Request pump & valve stop'),
      ),
    ],
  );
}
