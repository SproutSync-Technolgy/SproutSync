part of '../../app/field_app.dart';

class _BatchPage extends StatefulWidget {
  const _BatchPage(this.staff, this.id);
  final _WorkState staff;
  final int id;
  @override
  State<_BatchPage> createState() => _BatchDetail();
}

class _BatchDetail extends State<_BatchPage> {
  late final staff = widget.staff;
  late Future<Json> detail = staff.repo.detail(widget.id);
  void reload() {
    if (mounted) {
      setState(() {
        detail = staff.repo.detail(widget.id);
      });
    }
  }

  Future<void> transition(_Batch b, String action, String label) async {
    bool saved = false;
    if (action == 'recordHarvest') {
      var good = '', bad = '0', reason = '';
      bool drained = false;
      saved = await _sheet(
        context,
        label,
        (update) => [
          _hint(
            'Drain the sample and use the scale before recording the weights.',
          ),
          _input('Good to sell (kg)', (v) => good = v, number: true, length: 8),
          _input(
            'Thrown out (kg)',
            (v) => bad = v,
            initial: '0',
            number: true,
            length: 8,
          ),
          _input('Rejection reason', (v) => reason = v, length: 300),
          CheckboxListTile(
            value: drained,
            onChanged: (v) => update(() => drained = v!),
            title: const Text('I weighed the drained sprouts.'),
          ),
        ],
        () async {
          final g = double.tryParse(good), r = double.tryParse(bad);
          if (!drained ||
              g == null ||
              r == null ||
              !g.isFinite ||
              !r.isFinite ||
              g < 0 ||
              r < 0 ||
              g + r <= 0) {
            throw 'Check both weights and confirm the drained sample.';
          }
          if (r > 0 && reason.trim().isEmpty) {
            throw 'Include the rejection reason.';
          }
          await staff.write(action, [
            b.id,
            {
              'marketableKg': g,
              'rejectedKg': r,
              'reason': r == 0 ? 'No rejected sprouts' : reason,
              'at': DateTime.now().toUtc().toIso8601String(),
              'drained': true,
            },
          ]);
        },
        submit: 'Save harvest',
      );
    } else if (action == 'recordSanitation') {
      const steps = [
        'Tray washed and rinsed',
        'Spray nozzles flushed',
        'Drain line cleared',
        'Approved sanitizing cycle finished',
        'Looked clean and smelled fresh',
      ];
      final checked = <String>{};
      saved = await _sheet(
        context,
        label,
        (update) => [
          for (final s in steps)
            CheckboxListTile(
              value: checked.contains(s),
              title: Text(s),
              onChanged: (v) => update(() {
                if (v == true) {
                  checked.add(s);
                } else {
                  checked.remove(s);
                }
              }),
            ),
        ],
        () async {
          if (checked.length != steps.length) {
            throw 'Finish every step before releasing this tray.';
          }
          await staff.write(action, [b.id, steps]);
        },
        submit: 'Release tray',
      );
    } else if (action == 'addBatchNote' || action == 'cancelBatch') {
      var note = '';
      saved = await _sheet(
        context,
        label,
        (_) => [
          _input(
            action == 'addBatchNote' ? 'Note' : 'Reason for stopping',
            (v) => note = v,
            length: 1000,
            lines: 3,
          ),
        ],
        () async {
          if (note.trim().length < (action == 'cancelBatch' ? 5 : 2)) {
            throw 'Include more detail.';
          }
          if (action == 'cancelBatch' &&
              !await _confirm(
                context,
                'Stop this batch?',
                'Archive ${b.code} and keep its history.',
                'Stop batch',
              )) {
            throw 'Batch is still active.';
          }
          await staff.write(action, [b.id, note]);
        },
      );
    } else if (action == 'requestEvaluation') {
      saved = await staff.ask(context, b);
    } else if (await _confirm(
      context,
      '$label?',
      'Update ${b.code} · ${b.tray}.',
      label,
    )) {
      try {
        await staff.write(action, [b.id]);
        saved = true;
      } catch (e) {
        if (mounted) _message(context, _error(e));
      }
    }
    if (saved) reload();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Json>(
    future: detail,
    builder: (c, s) {
      final result = s.data;
      if (result == null || s.connectionState != ConnectionState.done) {
        return Scaffold(
          appBar: AppBar(title: const Text('Batch')),
          body: s.hasError
              ? _hint(
                  _error(s.error!),
                  warn: true,
                  action: TextButton(
                    onPressed: reload,
                    child: const Text('Retry'),
                  ),
                )
              : _busy(),
        );
      }
      final b = _Batch(result['batch']);
      final checks = _rows(result['evaluations']).map(_Check.new);
      final operations = result['allowed_actions'] as List;
      final action = operations
          .where(
            (a) => [
              'beginGrowing',
              'markReady',
              'recordHarvest',
              'recordSanitation',
            ].contains(a),
          )
          .firstOrNull;
      final label = const {
        'beginGrowing': 'Begin growing',
        'markReady': 'Mark ready',
        'recordHarvest': 'Record harvest',
        'recordSanitation': 'Cleaning checklist',
      }[action];
      final events = _rows(result['watering']);
      return Scaffold(
        appBar: AppBar(title: Text(b.code, style: _mono)),
        bottomNavigationBar: action == null || label == null
            ? null
            : _bar(
                FilledButton(
                  onPressed: () => transition(b, action, label),
                  child: Text(label),
                ),
              ),
        body: ListView(
          padding: _pad,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: _photo(
                b.ready
                    ? 'harvest'
                    : b.stage == 'soaking'
                    ? 'early'
                    : 'growing',
              ),
            ),
            const Text('Illustration of the growing stage', style: _small),
            _gap,
            Text('${b.tray} · ${_titleCase(b.stage)}', style: _title),
            Text(b.active ? b.age : 'Finished', style: _small),
            if ((b.total ?? 0) > 0)
              LinearProgressIndicator(
                value: (b.day / b.total!).clamp(0.0, 1.0),
              ),
            _card([
              _grid([
                _field('Seed lot', b.details['seedLot'], code: true),
                _field(
                  'Seed weight',
                  _metric(b.raw['seed_weight_grams'], ' g'),
                ),
                _field('Started', _date(b.raw['started_at'])),
                _field('Target harvest', _date(b.raw['target_harvest_at'])),
              ]),
              _field(
                'Recipe',
                _rows(staff.data.data['profiles'])
                        .where((p) => p['id'] == b.details['profileId'])
                        .firstOrNull?['name'] ??
                    b.details['profileId'],
              ),
              if (b.details['harvest'] != null)
                _field(
                  'Marketable weight',
                  _metric(b.details['harvest']['marketableKg'], ' kg'),
                ),
              if (b.details['closedReason'] != null)
                _field('Stopped', b.details['closedReason']),
            ]),
            _section('Watering'),
            Text(
              events.isEmpty
                  ? 'No recorded waterings.'
                  : '${events.length} recent records · ${events.fold<double>(0, (n, r) => n + r["volume_ml"])} mL',
            ),
            _section('Quality checks'),
            for (final r in checks) staff.checkTile(r),
            if (operations.contains('requestEvaluation') &&
                !checks.any((r) => !r.rated))
              OutlinedButton(
                onPressed: () => transition(
                  b,
                  'requestEvaluation',
                  'Ask for a quality check',
                ),
                child: const Text('Ask for a quality check'),
              ),
            _section('Operator notes'),
            Text(_value(b.raw['notes'], 'No starting notes.')),
            for (final n in _rows(b.details['operatorNotes']))
              _card([Text(n['text']), Text(_date(n['at']), style: _small)]),
            if (operations.contains('addBatchNote'))
              OutlinedButton(
                onPressed: () => transition(b, 'addBatchNote', 'Add note'),
                child: const Text('Add note'),
              ),
            for (final e in _rows(result['evidence']))
              _field(e['title'], e['result']),
            if (staff.user.grower && b.active && b.stage != 'harvested')
              TextButton(
                onPressed: () => transition(b, 'cancelBatch', 'Stop batch'),
                child: const Text('Stop batch'),
              ),
          ],
        ),
      );
    },
  );
}
