part of '../../app/field_app.dart';

extension _Evaluator on _WorkState {
  List<_Check> get queue => data.checks.where((r) => !r.rated).toList()
    ..sort(
      (a, b) =>
          _value(a.raw['requestedAt']).compareTo(_value(b.raw['requestedAt'])),
    );
  Widget checkTile(_Check r, {bool feature = false}) => Card(
    clipBehavior: Clip.antiAlias,
    child: InkWell(
      onTap: () => openCheck(r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (feature) _photo('harvest', height: 156),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(_value(r.raw['code']), style: _mono),
                    _tag(r.label, warning: r.status == 'pending'),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: Text(_value(r.raw['grower']), style: _bold),
                    ),
                    const Icon(Icons.chevron_right),
                  ],
                ),
                Text(
                  _date(r.rated ? r.raw['completedAt'] : r.raw['requestedAt']),
                  style: _small,
                ),
                if (feature) ...[
                  _gap,
                  Text(
                    _value(
                      r.raw['handoff'],
                      'Review the shared sample and notes.',
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Open quality check →',
                    style: TextStyle(
                      color: FieldColors.forest,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    ),
  );
  List<Widget> checkerHome() {
    final next = queue;
    final recent = data.checks.where((r) => r.rated).toList()
      ..sort(
        (a, b) => _value(
          b.raw['completedAt'],
        ).compareTo(_value(a.raw['completedAt'])),
      );
    return [
      _section(
        'Next up',
        trailing: TextButton(
          onPressed: () => change(() {
            requests = 0;
            queueFilter = 'All';
            tab = 1;
          }),
          child: const Text('All requests →'),
        ),
      ),
      if (next.isEmpty)
        _hint(
          'No samples waiting. Requests from growers who share access will appear here.',
          icon: Icons.task_alt,
        )
      else
        checkTile(next.first, feature: true),
      if (next.length > 1) _section('Also waiting'),
      for (final r in next.skip(1).take(3)) checkTile(r),
      _section('Recently rated'),
      if (recent.isEmpty)
        const Text('Completed ratings will appear here.', style: _small),
      for (final r in recent.take(4)) checkTile(r),
      if (data.batches.isNotEmpty)
        _link(
          'Shared batches',
          Icons.layers_outlined,
          () => change(() {
            requests = 2;
            tab = 1;
          }),
          desc: '${data.batches.length} available',
        ),
    ];
  }

  List<Widget> requestsTab() {
    final items = requests == 1
        ? data.checks.reversed.where((r) => r.rated)
        : queue.where((r) => queueFilter == 'All' || r.label == queueFilter);
    return [
      _pillTabs(
        ['To check', 'Rated', 'Batches'],
        requests,
        (v) => change(() => requests = v),
      ),
      if (requests == 0)
        _pills(
          ['All', 'New', 'Checking'],
          queueFilter,
          (v) => change(() => queueFilter = v),
        ),
      if (requests == 2)
        ...batchList()
      else ...[
        if (items.isEmpty)
          _hint(
            requests == 0
                ? 'No matching requests.'
                : 'No completed ratings yet.',
          ),
        for (final item in items) checkTile(item),
      ],
    ];
  }
}
