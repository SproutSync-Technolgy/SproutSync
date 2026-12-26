part of '../../app/field_app.dart';

/// Public directory with a local-only list of saved grower IDs.
class BuyerDirectory extends StatefulWidget {
  /// No staff session is used to browse or submit a listing report.
  const BuyerDirectory({
    super.key,
    required this.onExit,
    this.onSignIn,
    this.api,
  });

  /// Return to entry.
  final VoidCallback onExit;

  /// Choose a staff role.
  final VoidCallback? onSignIn;

  /// Injectable anonymous transport for widget tests.
  final MobileApi? api;
  @override
  State<BuyerDirectory> createState() => _Directory();
}

class _Directory extends State<BuyerDirectory> {
  late final repo = _BuyerRepository(widget.api ?? MobileApi(() => null));
  final search = TextEditingController();
  final saved = ValueNotifier<Set<String>>({});
  int tab = 0, serial = 0, total = 0;
  Timer? debounce;
  bool loading = false, more = false, writing = false;
  String? failure;
  String city = 'All cities', order = 'Top rated', stock = 'All', home = 'All';
  Json stats = {};
  List<String> cities = [];
  List<_Store> stores = [];
  @override
  void initState() {
    super.initState();
    restore();
    load();
  }

  Future<void> restore() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (mounted && !writing) {
        saved.value = (prefs.getStringList('savedStores') ?? []).toSet();
      }
    } catch (_) {
      if (mounted) _message(context, 'Saved growers could not be restored.');
    }
  }

  Future<void> save(Set<String> ids) async {
    if (writing) return;
    writing = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!await prefs.setStringList('savedStores', ids.toList())) {
        throw StateError('save');
      }
      if (mounted) saved.value = ids;
    } catch (_) {
      if (mounted) _message(context, 'Could not save changes on this device.');
    } finally {
      writing = false;
    }
  }

  Widget heart(_Store s) => ValueListenableBuilder(
    valueListenable: saved,
    builder: (c, ids, _) {
      final has = ids.contains(s.id);
      return IconButton.filledTonal(
        style: IconButton.styleFrom(
          backgroundColor: Colors.white,
          minimumSize: const Size.square(48),
        ),
        tooltip: has ? 'Remove from saved' : 'Save grower',
        icon: Icon(
          has ? Icons.favorite : Icons.favorite_border,
          color: has ? FieldColors.rose : FieldColors.ink,
        ),
        onPressed: () {
          final next = {...ids};
          if (has) {
            next.remove(s.id);
          } else {
            next.add(s.id);
          }
          save(next);
        },
      );
    },
  );
  @override
  void dispose() {
    serial++;
    debounce?.cancel();
    search.dispose();
    saved.dispose();
    if (widget.api == null) repo.api.close();
    super.dispose();
  }

  Future<void> load({bool append = false}) async {
    debounce?.cancel();
    final seq = ++serial;
    setState(() {
      loading = true;
      failure = null;
      if (!append) {
        stores = [];
        more = false;
      }
    });
    try {
      if (tab == 2) {
        final out = <_Store>[];
        Future<_Store?> favorite(String id) async {
          try {
            return await repo.detail(id);
          } on ApiFailure catch (e) {
            if (e.status != 404) rethrow;
            return null;
          }
        }

        // Keep the saved order while limiting concurrent network requests.
        final ids = saved.value.toList();
        for (int i = 0; i < ids.length; i += 4) {
          if (!mounted || seq != serial) return;
          final group = await Future.wait(ids.skip(i).take(4).map(favorite));
          out.addAll(group.whereType<_Store>());
        }
        if (mounted && seq == serial) setState(() => stores = out);
        return;
      }
      final results = await repo.list({
        'offset': '${stores.length}',
        'limit': '20',
        if (tab == 1) ...{
          'q': search.text.trim(),
          if (city != 'All cities') 'city': city,
          if (stock != 'All')
            'availability': stock.toLowerCase().replaceAll(' ', '_'),
          'sort': order.toLowerCase().replaceAll(' ', '_'),
        },
        if (tab == 0 && home == 'In stock') 'availability': 'available',
      });
      if (!mounted || seq != serial) return;
      setState(() {
        cities = List<String>.from(results['cities']);
        stats = results['stats'];
        total = results['total'];
        more = results['has_more'];
        stores = [...stores, ..._rows(results['items']).map(_Store.new)];
      });
    } catch (e) {
      if (mounted && seq == serial) setState(() => failure = _error(e));
    } finally {
      if (mounted && seq == serial) setState(() => loading = false);
    }
  }

  void pick(int next) {
    setState(() => tab = next);
    if (tab != 3) {
      load();
    } else {
      serial++;
      debounce?.cancel();
    }
  }

  Future<void> details(_Store store) async {
    await _go(context, _StoreDetail(repo, store, heart(store)));
    if (mounted && tab == 2) load();
  }

  Widget tile(_Store s) {
    final photo = tab == 0;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => details(s),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (photo)
              Stack(
                children: [
                  AspectRatio(
                    aspectRatio: 16 / 9,
                    child: _photo(s.raw['photo_key']),
                  ),
                  Positioned(
                    top: 12,
                    left: 12,
                    child: _tag(
                      s.stock,
                      warning: s.stock == 'Limited stock',
                      danger: s.stock == 'Sold out',
                    ),
                  ),
                  Positioned(right: 10, top: 8, child: heart(s)),
                ],
              ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (s.raw['under_review'] == true)
                    _tag('Listing under review', warning: true),
                  if (photo)
                    const Text(
                      '✓  Approved grower',
                      style: TextStyle(
                        color: FieldColors.forest,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                  Row(
                    children: [
                      Expanded(
                        child: Text(s.name, style: photo ? _title : _bold),
                      ),
                      if (!photo) heart(s),
                    ],
                  ),
                  Text(s.address, style: _small),
                  _gap,
                  Wrap(
                    spacing: 14,
                    runSpacing: 6,
                    children: [
                      Text(
                        s.cost,
                        style: _bold.copyWith(color: FieldColors.forest),
                      ),
                      Text(s.rate, style: _small),
                      if (!photo) _tag(s.stock),
                    ],
                  ),
                  if (_value(s.raw['hours'], '').isNotEmpty)
                    Text('Pickup · ${s.raw["hours"]}', style: _small),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget selector(
    String label,
    String value,
    List<String> items,
    ValueChanged<String> change,
  ) => DropdownButtonFormField<String>(
    key: ValueKey('$label$value'),
    isExpanded: true,
    initialValue: items.contains(value) ? value : null,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final v in items)
        DropdownMenuItem(
          value: v,
          child: Text(v, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (v) {
      if (v != null) {
        change(v);
        load();
      }
    },
  );
  void info(bool privacy) => _go(
    context,
    Scaffold(
      appBar: AppBar(title: Text(privacy ? 'Privacy & data' : 'Help & safety')),
      body: ListView(
        padding: _pad,
        children: privacy
            ? [
                _card([
                  const Text('Saved on this phone', style: _title),
                  _gap,
                  const Text(
                    'Saved growers are stored as listing IDs on this phone. Clear them in Saved. A hidden store can no longer be opened.',
                  ),
                ]),
                _hint(
                  'Reports go to administrators. Leave contact details and payment information out of the report. The service limits repeated reports by network address.',
                ),
              ]
            : [
                _card([
                  const Text('Buying directly', style: _title),
                  _gap,
                  const Text(
                    'Compare prices per kilogram and minimum orders. Confirm stock, pickup time and the final price with the grower before travelling.',
                  ),
                ]),
                _hint(
                  'SproutSync does not collect payment. Never send passwords, verification codes or deposits.',
                  warn: true,
                ),
                _hint(
                  'Independent quality checkers rate samples. Use Report this listing on the contact page for incorrect details or safety concerns.',
                ),
              ],
      ),
    ),
  );
  Widget account() => _card([
    const Text('Browsing as a guest', style: _title),
    const Text('No account needed.', style: _small),
    _gap,
    FilledButton(
      onPressed: widget.onSignIn ?? widget.onExit,
      child: const Text('Grower or evaluator sign in'),
    ),
    _link(
      'Saved growers (${saved.value.length})',
      Icons.favorite_outline,
      () => pick(2),
    ),
    _link('Help & safety', Icons.help_outline, () => info(false)),
    _link('Privacy & data', Icons.shield_outlined, () => info(true)),
    _link(
      'Replay introduction',
      Icons.replay,
      () => WelcomeFlow.replay(context),
    ),
    TextButton(
      onPressed: widget.onExit,
      child: const Text('Leave guest browsing'),
    ),
    const Text('SproutSync · $appVersion', style: _small),
  ]);
  @override
  Widget build(BuildContext context) {
    final filtered = stores
        .where(
          (s) => tab == 2
              ? saved.value.contains(s.id)
              : tab != 0 || home != 'Top rated' || (s.score ?? 0) >= 4,
        )
        .toList();
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (did, _) {
        if (!did) {
          if (tab != 0) {
            pick(0);
          } else {
            widget.onExit();
          }
        }
      },
      child: Scaffold(
        appBar: tab == 0
            ? null
            : AppBar(
                automaticallyImplyLeading: false,
                title: Text(['', 'Search', 'Saved', 'Account'][tab]),
                actions: [
                  if (tab == 2 && saved.value.isNotEmpty)
                    TextButton(
                      onPressed: () async {
                        if (await _confirm(
                          context,
                          'Clear saved growers?',
                          'This removes favorites from this device.',
                          'Clear all',
                        )) {
                          await save({});
                          if (mounted) load();
                        }
                      },
                      child: const Text('Clear all'),
                    ),
                ],
                bottom: tab == 1
                    ? PreferredSize(
                        preferredSize: Size.fromHeight(
                          MediaQuery.textScalerOf(context).scale(24) + 54,
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 6,
                          ),
                          child: TextField(
                            controller: search,
                            textInputAction: TextInputAction.search,
                            onChanged: (_) {
                              serial++;
                              debounce?.cancel();
                              debounce = Timer(
                                const Duration(milliseconds: 300),
                                load,
                              );
                            },
                            onSubmitted: (_) => load(),
                            decoration: const InputDecoration(
                              prefixIcon: Icon(Icons.search),
                              hintText: 'Grower, city or ID',
                            ),
                          ),
                        ),
                      )
                    : null,
              ),
        bottomNavigationBar: _nav(
          context,
          const [
            ('Home', Icons.home_outlined),
            ('Search', Icons.search),
            ('Saved', Icons.favorite_border),
            ('Account', Icons.person_outline),
          ],
          tab,
          pick,
        ),
        body: RefreshIndicator(
          onRefresh: load,
          child: ListView(
            key: ValueKey(tab),
            physics: const AlwaysScrollableScrollPhysics(),
            padding: EdgeInsets.zero,
            children: [
              if (tab == 0)
                _hero(
                  'Fresh togue from approved growers near you',
                  [
                    FilledButton.tonalIcon(
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: FieldColors.muted,
                        alignment: Alignment.centerLeft,
                      ),
                      onPressed: () => pick(1),
                      icon: const Icon(Icons.search),
                      label: const Text('Grower, city or ID'),
                    ),
                    _gap,
                    _stats(context, [
                      (_value(stats['approved_count']), 'Approved growers'),
                      (_value(stats['in_stock_count']), 'In stock'),
                      (_value(stats['avg_rating']), 'Avg. rating'),
                    ]),
                  ],
                  kicker: 'Guest browsing',
                  actions: IconButton(
                    onPressed: () => info(false),
                    tooltip: 'Buying help',
                    icon: const Icon(Icons.help_outline, color: Colors.white),
                  ),
                ),
              Padding(
                padding: _pad,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (tab == 3)
                      account()
                    else ...[
                      if (tab == 0) ...[
                        _section(
                          'Growers near you',
                          trailing: TextButton(
                            onPressed: () => pick(1),
                            child: const Text('See all'),
                          ),
                        ),
                        _pills(['All', 'In stock', 'Top rated'], home, (v) {
                          home = v;
                          load();
                        }),
                      ],
                      if (tab == 1) ...[
                        _pills(
                          ['All', 'Available', 'Limited', 'Sold out'],
                          stock,
                          (v) {
                            stock = v;
                            load();
                          },
                        ),
                        _gap,
                        _grid([
                          selector('City', city, [
                            'All cities',
                            ...cities,
                          ], (v) => city = v),
                          selector('Sort', order, [
                            'Top rated',
                            'Lowest price',
                            'Next harvest',
                          ], (v) => order = v),
                        ]),
                        _gap,
                        if (!loading)
                          Text('$total matching growers', style: _small),
                      ],
                      if (tab == 2 && saved.value.isEmpty)
                        _hint(
                          'No saved growers yet',
                          action: TextButton(
                            onPressed: () => pick(1),
                            child: const Text('Browse growers'),
                          ),
                        ),
                      if (!loading &&
                          failure == null &&
                          filtered.isEmpty &&
                          (tab != 2 || saved.value.isNotEmpty))
                        _hint(
                          tab == 2
                              ? 'These growers are no longer listed.'
                              : 'No matching growers. Try another search or filter.',
                        ),
                      for (final store in filtered) tile(store),
                      if (loading)
                        _busy()
                      else if (failure != null)
                        _hint(
                          failure!,
                          warn: true,
                          action: TextButton(
                            onPressed: () => load(append: stores.isNotEmpty),
                            child: const Text('Try again'),
                          ),
                        )
                      else if (more)
                        OutlinedButton(
                          onPressed: () => load(append: true),
                          child: const Text('Load more'),
                        ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
