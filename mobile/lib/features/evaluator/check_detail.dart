part of '../../app/field_app.dart';

const _qualities = [
  'Appearance & color',
  'Length & uniformity',
  'Freshness & odor',
  'Texture & crispness',
];
const _descriptions = [
  'Choose a rating',
  'Poor',
  'Fair',
  'Good',
  'Very good',
  'Excellent',
];

class _CheckPage extends StatefulWidget {
  const _CheckPage(this.staff, this.check);
  final _WorkState staff;
  final _Check check;
  @override
  State<_CheckPage> createState() => _CheckState();
}

class _CheckState extends State<_CheckPage> {
  late final staff = widget.staff;
  late final id = widget.check.batch;
  late Future<Json> detail = staff.repo.detail(id);
  bool busy = false;
  Future<void> start(_Check check) async {
    if (!await _confirm(
          context,
          'Start this quality check?',
          'Confirm that ${check.raw["code"]} matches the sample. Only you will be able to finish this check.',
          'Start the check',
        ) ||
        !mounted) {
      return;
    }
    setState(() => busy = true);
    try {
      await staff.write('claimEvaluation', [check.id]);
      if (mounted) {
        setState(() {
          detail = staff.repo.detail(id);
        });
      }
    } catch (e) {
      if (mounted) _message(context, _error(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Json>(
    future: detail,
    builder: (c, s) {
      final row = _rows(
        s.data?['evaluations'],
      ).where((r) => r['id'] == widget.check.id).firstOrNull;
      if (row == null || s.connectionState != ConnectionState.done) {
        return Scaffold(
          appBar: AppBar(title: const Text('Quality check')),
          body: s.connectionState != ConnectionState.done
              ? _busy()
              : _hint(
                  'This check is unavailable. Return to your queue and refresh.',
                  warn: true,
                ),
        );
      }
      final check = _Check(row), b = _Batch(s.data!['batch']);
      final device = staff.data.devices
          .where((d) => '${d.id}' == b.details['chamberId'])
          .firstOrNull;
      return Scaffold(
        appBar: AppBar(title: const Text('Quality check')),
        bottomNavigationBar: staff.user.grower || check.rated
            ? null
            : _bar(
                FilledButton(
                  onPressed: busy
                      ? null
                      : () async {
                          if (check.status == 'pending') {
                            await start(check);
                          } else {
                            final done = await _go<bool>(
                              context,
                              _Rate(staff, check),
                            );
                            if (mounted && done == true) {
                              setState(() {
                                detail = staff.repo.detail(id);
                              });
                            }
                          }
                        },
                  child: Text(
                    check.status == 'pending'
                        ? 'Start the check'
                        : 'Rate sample',
                  ),
                ),
              ),
        body: ListView(
          padding: _pad,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: _photo('harvest'),
            ),
            const Text(
              'Illustration only. Use the physical sample for your rating.',
              style: _small,
            ),
            _gap,
            _tag(check.label),
            Text('${b.code} · ${b.tray}', style: _title),
            Text(_value(row['grower']), style: _bold),
            Text(_value(row['organization'], '')),
            if (check.rated) ...[
              _section('Published rating'),
              _card([
                Text('${row["rating"]} / 5', style: _title),
                for (final q in _qualities) _field(q, row['criteria']?[q]),
                _field('Observations', row['observations']),
                if (_value(row['discrepancy'], '').isNotEmpty)
                  _field('Differences', row['discrepancy']),
              ]),
            ],
            _card([
              _field('Stage', _titleCase(b.stage)),
              _field(
                'Harvest weight · marketable',
                _metric(b.details['harvest']?['marketableKg'], ' kg'),
              ),
              _field('Sample handoff', row['handoff']),
              _field('Grower notes', row['notes']),
            ]),
            _section('Shared evidence'),
            if (_rows(s.data!['evidence']).isEmpty)
              const Text('No evidence attached.'),
            for (final e in _rows(s.data!['evidence']))
              _card([
                _field(e['title'], e['result']),
                Text(_value(e['notes'])),
              ]),
            if (device != null) ...[
              _section('Chamber conditions'),
              staff.freshness(device),
              staff.readings(device, compact: true),
            ],
          ],
        ),
      );
    },
  );
}

class _Rate extends StatefulWidget {
  const _Rate(this.staff, this.check);
  final _WorkState staff;
  final _Check check;
  @override
  State<_Rate> createState() => _Scoring();
}

class _Scoring extends State<_Rate> {
  int overall = 0;
  final scores = <String, int>{};
  String notes = '', difference = '';
  bool attested = false, busy = false;
  String? error;
  bool get complete =>
      attested &&
      overall > 0 &&
      scores.length == 4 &&
      notes.trim().length >= 20;
  Widget scale(
    String label,
    int selected,
    ValueChanged<int> select, {
    bool hero = false,
  }) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    runSpacing: 6,
    children: [
      for (int n = 1; n <= 5; n++)
        Semantics(
          label: '$label $n of 5',
          button: true,
          selected: n == selected,
          excludeSemantics: true,
          child: Material(
            color: hero
                ? n <= selected
                      ? FieldColors.lime
                      : FieldColors.track
                : n == selected
                ? FieldColors.ink
                : FieldColors.track,
            borderRadius: BorderRadius.circular(22),
            child: InkWell(
              borderRadius: BorderRadius.circular(22),
              onTap: () => select(n),
              child: Container(
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Center(
                  widthFactor: 1,
                  heightFactor: 1,
                  child: hero
                      ? Icon(
                          n <= selected ? Icons.spa : Icons.spa_outlined,
                          color: FieldColors.forest,
                        )
                      : Text(
                          '$n',
                          style: _bold.copyWith(
                            color: n == selected
                                ? Colors.white
                                : FieldColors.ink,
                          ),
                        ),
                ),
              ),
            ),
          ),
        ),
    ],
  );
  Future<void> submit() async {
    final summary = [
      '${widget.check.raw["code"]} · $overall / 5',
      for (final q in _qualities) '$q · ${scores[q]}',
      'Published ratings cannot be edited.',
    ].join('\n');
    if (!await _confirm(context, 'Publish this rating?', summary, 'Publish') ||
        !mounted) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.staff.write('submitEvaluation', [
        widget.check.id,
        {
          'rating': overall,
          'criteria': scores,
          'observations': notes.trim(),
          'discrepancy': difference.trim(),
          'attested': attested,
        },
      ]);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => error = _error(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Rate sample')),
    bottomNavigationBar: _bar(
      FilledButton(
        onPressed: complete && !busy ? submit : null,
        child: Text(busy ? 'Publishing…' : 'Publish rating'),
      ),
    ),
    body: ListView(
      padding: _pad,
      children: [
        Text(_value(widget.check.raw['code']), style: _mono),
        _section('Overall rating'),
        scale(
          'Overall',
          overall,
          (v) => setState(() => overall = v),
          hero: true,
        ),
        _gap,
        Text(
          _descriptions[overall],
          textAlign: TextAlign.center,
          style: _title,
        ),
        _section('Score each quality'),
        for (final q in _qualities)
          _card([
            Text(q, style: _bold),
            _gap,
            scale(q, scores[q] ?? 0, (v) => setState(() => scores[q] = v)),
          ]),
        _input(
          'What did you notice?',
          (v) => setState(() => notes = v),
          length: 500,
          lines: 4,
        ),
        const Text('Write at least 20 characters.', style: _small),
        _input(
          'Differences from sensor readings (optional)',
          (v) => difference = v,
          length: 500,
          lines: 2,
        ),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          value: attested,
          onChanged: (v) => setState(() => attested = v!),
          title: const Text('I looked at a real sample from this batch.'),
        ),
        if (error != null) _hint(error!, warn: true),
      ],
    ),
  );
}
