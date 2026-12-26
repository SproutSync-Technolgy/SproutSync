part of '../../app/field_app.dart';

class _StoreDetail extends StatefulWidget {
  const _StoreDetail(this.repo, this.preview, this.heart);
  final _BuyerRepository repo;
  final _Store preview;
  final Widget heart;
  @override
  State<_StoreDetail> createState() => _DetailState();
}

class _DetailState extends State<_StoreDetail> {
  late Future<_Store> live = widget.repo.detail(widget.preview.id);
  @override
  Widget build(BuildContext context) => FutureBuilder<_Store>(
    future: live,
    builder: (c, snapshot) {
      final s = snapshot.data;
      return Scaffold(
        appBar: AppBar(title: const Text('Grower'), actions: [widget.heart]),
        bottomNavigationBar: s == null
            ? null
            : _bar(
                FilledButton(
                  onPressed: () => _go(context, _Contact(s, widget.repo)),
                  child: const Text('Contact the grower'),
                ),
              ),
        body: s == null
            ? snapshot.hasError
                  ? _hint(
                      _error(snapshot.error!),
                      warn: true,
                      action: TextButton(
                        onPressed: () => setState(() {
                          live = widget.repo.detail(widget.preview.id);
                        }),
                        child: const Text('Retry'),
                      ),
                    )
                  : _busy()
            : ListView(
                padding: _pad,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: _photo(s.raw['photo_key'], height: 220),
                  ),
                  _gap,
                  _tag(
                    s.stock,
                    warning: s.stock == 'Limited stock',
                    danger: s.stock == 'Sold out',
                  ),
                  _gap,
                  Text(s.name, style: _title),
                  Text(s.rate, style: _bold),
                  const Text(
                    'Ratings come from independent quality checkers.',
                    style: _small,
                  ),
                  if (s.raw['under_review'] == true)
                    _hint(
                      'Listing under review. Confirm all details directly.',
                      warn: true,
                    ),
                  _card([
                    _grid([
                      _field('Price per kg', s.cost),
                      _field('Minimum order', '${s.raw["min_order_kg"]} kg'),
                      _field('Next harvest', _date(s.raw['next_harvest_at'])),
                      _field('Pickup hours', s.raw['hours']),
                    ]),
                    _field('Pickup location', s.address),
                  ]),
                  _section('About this grower'),
                  Text(_value(s.raw['description'], 'No description yet.')),
                  _section('Latest recorded harvest'),
                  Text(
                    _value(
                      s.raw['latest_harvest']?['code'],
                      'No public harvest record.',
                    ),
                  ),
                  _section('Quality ratings'),
                  if (_rows(s.raw['ratings']).isEmpty)
                    const Text('No public ratings yet.'),
                  for (final r in _rows(s.raw['ratings']))
                    _card([
                      Text('★ ${r["rating"]} / 5', style: _bold),
                      Text(_date(r['created_at']), style: _small),
                    ]),
                ],
              ),
      );
    },
  );
}

class _Contact extends StatelessWidget {
  const _Contact(this.s, this.repo);
  final _Store s;
  final _BuyerRepository repo;
  @override
  Widget build(BuildContext context) {
    final phone = _value(
      s.raw['contact_phone'],
      '',
    ).replaceAll(RegExp('[ ()-]'), '');
    final email = _value(s.raw['contact_email'], '');
    Future<void> open(String scheme, String value) async {
      try {
        if (await launchUrl(
          Uri(scheme: scheme, path: value),
          mode: LaunchMode.externalApplication,
        )) {
          return;
        }
      } catch (_) {}
      if (context.mounted) {
        _message(
          context,
          'No compatible app. Select and copy the contact below.',
        );
      }
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Contact the grower')),
      body: ListView(
        padding: _pad,
        children: [
          Text(s.name, style: _title),
          _card([
            if (RegExp(r'^\+?[0-9]{7,16}$').hasMatch(phone)) ...[
              _link('Call', Icons.phone_outlined, () => open('tel', phone)),
              _link('Message', Icons.sms_outlined, () => open('sms', phone)),
              SelectableText(phone),
            ],
            if (email.isNotEmpty) ...[
              _link('Email', Icons.mail_outline, () => open('mailto', email)),
              SelectableText(email),
            ],
            if (phone.isEmpty && email.isEmpty)
              const Text('No contact listed.'),
          ]),
          _section('Before you contact'),
          Text(
            '✓  Confirm ${s.cost} and minimum order.\n✓  Ask about fresh stock.\n✓  Agree on pickup at ${s.address}.',
          ),
          _gap,
          _hint(
            'Stay safe. Pay directly at pickup. SproutSync has no online payments.',
            warn: true,
          ),
          OutlinedButton.icon(
            onPressed: () => _go(context, _Report(s, repo)),
            icon: const Icon(Icons.flag_outlined),
            label: const Text('Report this listing'),
          ),
        ],
      ),
    );
  }
}
