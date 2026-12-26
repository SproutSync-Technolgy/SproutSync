part of '../../app/field_app.dart';

extension _Machine on _WorkState {
  Widget freshness(_Chamber d) {
    final live = d.fresh && failure == null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _tag(
          live
              ? 'Live packet'
              : d.raw['received_at'] == null
              ? 'No readings'
              : 'Offline or stale · last reading',
          warning: !live,
        ),
        if (d.raw['received_at'] != null)
          Text(_date(d.raw['received_at']), style: _small),
      ],
    );
  }

  Widget readings(_Chamber d, {bool compact = false}) => _grid([
    for (final m in [
      ('Air warmth', 'temperature_c', ' °C'),
      ('Air moisture', 'humidity_percent', '%'),
      ('Water temperature', 'water_temperature_c', ' °C'),
      ('Light', 'light_lux', ' lx'),
      if (!compact) ...[
        ('Clean water', 'water_level_percent', '%'),
        ('Used water', 'wastewater_level_percent', '%'),
        ('Water flow', 'flow_lpm', ' L/min'),
      ],
    ])
      _card([
        Text(m.$1, style: _small),
        Text(_metric(d.latest[m.$2], m.$3), style: _mono),
      ]),
    if (!compact && d.latest['tray_weights_kg'] != null)
      _field('Tray weights · kg', d.latest['tray_weights_kg']),
  ]);
  List<Widget> machineTab() {
    final d = chamber;
    final list = data.alerts.where(
      (a) =>
          (a['device_id'] == null || a['device_id'] == d?.id) &&
          (alertFilter == 'All' ||
              (a['status'] == 'resolved') == (alertFilter == 'Resolved')),
    );
    final parts = d?.raw['parts'] as Json? ?? {};
    final live = d?.fresh == true && failure == null;
    final count = live ? d!.raw['healthy_count'] as int : 0;
    final known = live ? d!.raw['reported_count'] as int : 0;
    final repairs = _rows(
      data.data['maintenance'],
    ).where((m) => m['chamberId'] == d?.id.toString());
    return [
      if (data.devices.length > 1) chooseChamber(),
      if (d == null)
        noDevice()
      else ...[
        _card([
          Row(
            children: [
              _ring(
                known == 0 ? null : count / known,
                known == 0 ? '—' : '$count/$known',
                dark: true,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(d.name, style: _bold.copyWith(color: Colors.white)),
                    Text(
                      known == 0
                          ? 'Health unknown'
                          : 'Healthy checks · $count of $known reported',
                      style: const TextStyle(color: FieldColors.pale),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ], color: FieldColors.ink),
        freshness(d),
      ],
      _section(
        'Alerts',
        trailing: IconButton(
          tooltip: 'Refresh',
          onPressed: refresh,
          icon: const Icon(Icons.refresh),
        ),
      ),
      _pills(
        ['Open', 'Resolved', 'All'],
        alertFilter,
        (v) => change(() => alertFilter = v),
      ),
      if (list.isEmpty)
        _hint(
          'No ${alertFilter == "All" ? "matching" : alertFilter.toLowerCase()} alerts.',
          icon: Icons.notifications_none,
        ),
      for (final alert in list) alertCard(alert),
      if (d != null) ...[
        _section('Conditions'),
        readings(d),
        _section('Parts & diagnostics'),
        _card([
          for (final p in parts.entries)
            _field(
              p.key,
              !live || p.value == null
                  ? 'Unknown'
                  : p.value == true
                  ? 'OK'
                  : 'Fault',
            ),
          _field(
            'Water system',
            live && d.latest['flow_lpm'] != null
                ? 'Flow reading available'
                : 'Flow unconfirmed',
          ),
        ]),
        _section('Repairs'),
        if (user.grower) ...[
          FilledButton(
            onPressed: () => maintenance(),
            child: const Text('Ask for a repair'),
          ),
          OutlinedButton(
            onPressed: () => maintenance(done: true),
            child: const Text('I fixed something'),
          ),
        ],
        if (repairs.isEmpty) _hint('No repair records for this chamber.'),
        for (final m in repairs)
          _card([
            Text('${m["componentId"]} · ${m["status"]}', style: _bold),
            Text(_value(m['issue'])),
            Text(_date(m['at']), style: _small),
            if (user.grower && m['status'] == 'open')
              TextButton(
                onPressed: () async {
                  if (await _confirm(
                    context,
                    'Close repair?',
                    'Confirm the repair has been completed.',
                    'Close repair',
                  )) {
                    try {
                      await write('closeMaintenance', [m['id']]);
                    } catch (e) {
                      notify(_error(e));
                    }
                  }
                },
                child: const Text('Close repair'),
              ),
          ]),
      ],
    ];
  }

  Widget alertCard(Json a) => Card(
    child: ListTile(
      leading: const Icon(
        Icons.notifications_active_outlined,
        color: FieldColors.amber,
      ),
      title: Text(a['title'], style: _bold),
      subtitle: Text('${_titleCase(a["status"])} · ${_date(a["created_at"])}'),
      onTap: () => openAlert(a),
      trailing: const Icon(Icons.chevron_right),
    ),
  );
  Future<void> openAlert(Json a) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (c) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          padding: _pad,
          children: [
            Text(a['title'], style: _title),
            _gap,
            Text(_value(a['message'])),
            Text(_value(a['recommended_action'], '')),
            _gap,
            if (user.grower && a['status'] != 'resolved') ...[
              if (a['status'] == 'open')
                FilledButton(
                  onPressed: () => Navigator.pop(c, 'ack'),
                  child: const Text("I'm on it"),
                ),
              if (chamber != null)
                OutlinedButton(
                  onPressed: () => Navigator.pop(c, 'repair'),
                  child: const Text('Ask for repair'),
                ),
              TextButton(
                onPressed: () => Navigator.pop(c, 'resolve'),
                child: const Text('Already fixed? Say what you did'),
              ),
            ],
          ],
        ),
      ),
    );
    if (!mounted) return;
    if (action == 'ack') {
      try {
        await write('ackAlert', [a['id'], 'Acknowledged on mobile']);
      } catch (e) {
        notify(_error(e));
      }
    }
    if (action == 'repair') await maintenance(alert: a);
    if (action == 'resolve' && mounted) {
      var note = '';
      await _sheet(
        context,
        'Resolve alert',
        (_) => [
          _input('What did you do?', (s) => note = s, lines: 3, length: 500),
        ],
        () async {
          if (note.trim().length < 5) throw 'Describe your fix.';
          await write('resolveAlert', [a['id'], note]);
        },
      );
    }
  }

  Future<void> maintenance({bool done = false, Json? alert}) async {
    String part = 'Controller',
        priority = 'medium',
        issue = alert?['title'] ?? '';
    final device = alert?['device_id'] ?? chamber!.id;
    await _sheet(
      context,
      done ? 'Record repair' : 'Ask for a repair',
      (update) => [
        _choose('Component', part, {
          for (final v in [
            'Controller',
            'Storage',
            'Pump',
            'Valve',
            'Sensor',
            'Tank',
            'Other',
          ])
            v: v,
        }, (v) => part = v),
        _choose('Urgency', priority, {
          'low': 'Can wait',
          'medium': 'Soon',
          'high': 'Urgent',
        }, (v) => priority = v),
        _input(
          done ? 'What did you fix?' : "What's wrong?",
          (v) => issue = v,
          initial: issue,
          length: 500,
          lines: 4,
        ),
      ],
      () async {
        if (issue.trim().length < 10) {
          throw 'Describe the issue in at least 10 characters.';
        }
        await write('addMaintenance', [
          {
            'chamberId': device,
            'componentId': part,
            'priority': priority,
            'issue': issue,
            'kind': done ? 'record' : 'request',
          },
        ]);
      },
    );
  }
}
