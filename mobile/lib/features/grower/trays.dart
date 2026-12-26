part of '../../app/field_app.dart';

extension _Trays on _WorkState {
  _Batch? position(int i) => data.batches
      .where(
        (b) =>
            b.active &&
            b.details['tray'] == i &&
            b.details['chamberId'] == chamber?.id.toString(),
      )
      .firstOrNull;
  Widget slot(int i) {
    final b = position(i);
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(
        backgroundColor: FieldColors.mint,
        child: Text('$i'),
      ),
      title: Text(
        b == null ? 'Tray $i · Empty' : 'Tray $i · ${b.code}',
        style: _bold,
      ),
      subtitle: b == null
          ? const Text('Start a batch')
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${b.age} · ${_titleCase(b.stage)}'),
                if ((b.total ?? 0) > 0)
                  LinearProgressIndicator(
                    value: (b.day / b.total!).clamp(0.0, 1.0),
                  ),
              ],
            ),
      trailing: Icon(b == null ? Icons.add : Icons.chevron_right),
      onTap: () => b == null ? startBatch(i) : openBatch(b.id),
    );
  }

  Future<void> startBatch(int tray) async {
    final d = chamber!;
    var lot = '', kg = '', notes = '', profile = '';
    await _sheet(
      context,
      'Start a batch',
      (_) => [
        Text('${d.name} · Tray $tray', style: _bold),
        _input('Seed lot code', (s) => lot = s),
        _input(
          'Seed weight · 0.5–3 kg',
          (s) => kg = s,
          number: true,
          length: 8,
        ),
        _choose('Recipe', profile, {
          '': 'No reference profile',
          for (final p in _rows(data.data['profiles']))
            p['id']: _value(p['name'], 'Approved profile'),
        }, (s) => profile = s),
        _input('Notes (optional)', (s) => notes = s, lines: 2, length: 500),
      ],
      () async {
        final weight = double.tryParse(kg);
        if (weight == null || !weight.isFinite || weight < .5 || weight > 3) {
          throw 'Enter 0.5 to 3 kg.';
        }
        if (!RegExp(r'^[A-Za-z0-9-]{4,120}$').hasMatch(lot.trim())) {
          throw 'Use at least 4 letters, digits or hyphens for the seed lot.';
        }
        await write('startBatch', [
          {
            'chamberId': d.id,
            'tray': tray,
            'seedLot': lot.trim(),
            'seedKg': weight,
            'profileId': profile,
            'notes': notes,
          },
        ]);
      },
      submit: 'Start batch',
    );
  }

  Widget batchTile(_Batch b) => Card(
    child: ListTile(
      leading: const Icon(Icons.spa_outlined, color: FieldColors.forest),
      title: Text(b.code, style: _mono),
      subtitle: Text(
        '${b.tray} · ${b.active ? _titleCase(b.stage) : "Finished"}\n${_date(b.raw["started_at"])}',
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => openBatch(b.id),
    ),
  );
  List<Widget> batchList() {
    final items = data.batches.where((b) {
      final q = search.toLowerCase().trim();
      return ('${b.code} ${b.raw["seed_type"]} ${b.details["seedLot"]}'
              .toLowerCase()
              .contains(q)) &&
          switch (batchFilter) {
            'Growing' => b.active && !b.ready,
            'Ready' => b.active && b.ready,
            'Finished' => !b.active,
            _ => true,
          };
    });
    return [
      TextField(
        controller: query,
        onChanged: (v) => change(() => search = v),
        decoration: InputDecoration(
          hintText: 'Search batches',
          prefixIcon: const Icon(Icons.search),
          suffixIcon: IconButton(
            tooltip: 'Clear search',
            onPressed: () {
              query.clear();
              change(() => search = '');
            },
            icon: const Icon(Icons.clear),
          ),
        ),
      ),
      _pills(
        ['All', 'Growing', 'Ready', 'Finished'],
        batchFilter,
        (v) => change(() => batchFilter = v),
      ),
      if (items.isEmpty) _hint('No matching batches in this list.'),
      for (final b in items) batchTile(b),
      if (data.data['has_more'] == true)
        OutlinedButton(
          onPressed: moreBatches,
          child: const Text('Load more batches'),
        ),
    ];
  }

  List<Widget> trays() {
    final eligible = data.batches.where(
      (b) => b.ready && !data.checks.any((r) => r.batch == b.id),
    );
    return [
      _pillTabs(
        ['Trays', 'Quality checks', 'Watering'],
        section,
        (v) => change(() => section = v),
      ),
      if (data.devices.length > 1 && section != 1) chooseChamber(),
      if (section == 0) ...[
        if (chamber == null)
          noDevice()
        else
          for (int i = 1; i <= 3; i++)
            Card(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: slot(i),
              ),
            ),
        _section('Batches'),
        ...batchList(),
      ] else if (section == 1) ...[
        _section('Ready for a quality check'),
        if (eligible.isEmpty)
          _hint('Ready batches appear here after you mark them ready.'),
        for (final b in eligible)
          _card([
            Text(b.code, style: _mono),
            TextButton(
              onPressed: () => ask(context, b),
              child: const Text('Ask for a quality check'),
            ),
          ]),
        _section('Waiting for a rating'),
        if (!data.checks.any((r) => !r.rated))
          const Text('No open checks.', style: _small),
        for (final r in data.checks.where((r) => !r.rated)) checkTile(r),
        _section('Rated'),
        if (!data.checks.any((r) => r.rated))
          const Text('No ratings yet.', style: _small),
        for (final r in data.checks.reversed.where((r) => r.rated))
          checkTile(r),
      ] else
        ...watering(log: true),
    ];
  }

  Future<bool> ask(BuildContext c, _Batch b) async {
    String person = '', handoff = 'Pickup at the chamber', notes = '';
    final people = _rows(data.data['people']);
    if (people.isEmpty) {
      _message(
        c,
        'Share access with a quality checker on the web portal first.',
      );
      return false;
    }
    return _sheet(
      c,
      'Ask for a quality check',
      (update) => [
        Text(b.code, style: _mono),
        _choose('Evaluator', person, {
          '': 'Any granted evaluator · Shared board',
          for (final p in people) '${p["id"]}': p['name'],
        }, (v) => person = v),
        _choose('Sample handoff', handoff, {
          for (final v in ['Pickup at the chamber', 'Deliver to the evaluator'])
            v: v,
        }, (v) => update(() => handoff = v)),
        _input('Notes (optional)', (v) => notes = v, length: 300, lines: 3),
      ],
      () async {
        if (!await _confirm(
          c,
          'Send the request?',
          '${b.code} · $handoff',
          'Send request',
        )) {
          throw 'Request was not sent.';
        }
        await write('requestEvaluation', [
          b.id,
          person.isEmpty ? null : int.parse(person),
          notes,
          handoff,
        ]);
      },
      submit: 'Review request',
    );
  }
}
