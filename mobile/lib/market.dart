import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'field_widgets.dart';
import 'field_data.dart';
import 'workflow_api.dart';

const _photos = {
  'market': 'market-handoff.jpg',
  'harvest': 'sprouts-harvest-bowl.jpg',
  'packed': 'product-packed-sprouts.jpg',
  'early': 'sprouts-early-day1.jpg',
  'growing': 'sprouts-growing-day3.jpg',
};
const _slides = [
  (
    'market',
    'Find',
    'Fresh sprouts from growers near you',
    'Every grower is checked and approved before they appear.'
  ),
  (
    'harvest',
    'Compare',
    'See price, stock and a fair rating',
    'Independent evaluators score samples from growers.'
  ),
  (
    'packed',
    'Connect',
    'Message the grower, pay at pickup',
    'Arrange your order directly with the grower. No online payment is required.'
  )
];

/// First launch and guest browsing share the public directory with the web app.
class WelcomeFlow extends StatefulWidget {
  /// Routes staff to the session gate without leaving login above the workspace.
  const WelcomeFlow(
      {super.key, required this.onStaff, this.startAtWelcome = false});

  /// Opens sign-in.
  final VoidCallback onStaff;

  /// Skip the tour when returning from sign-in.
  final bool startAtWelcome;
  @override
  State<WelcomeFlow> createState() => _WelcomeFlowState();
}

class _WelcomeFlowState extends State<WelcomeFlow> {
  late int step = widget.startAtWelcome ? 3 : 0;
  bool buyer = false;
  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted && step == 0 && prefs.getBool('welcomeSeen') == true) {
        setState(() => step = 3);
      }
    });
  }

  void welcome() {
    setState(() => step = 3);
    SharedPreferences.getInstance()
        .then((prefs) => prefs.setBool('welcomeSeen', true));
  }

  Widget _choice(bool primary, String title, String subtitle, IconData icon,
      VoidCallback action) {
    final ink = primary ? Colors.white : FieldColors.ink;
    return Card(
        color: primary ? FieldColors.ink : Colors.white,
        clipBehavior: Clip.antiAlias,
        child: ListTile(
            onTap: action,
            contentPadding:
                const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            leading: CircleAvatar(
                backgroundColor: primary ? FieldColors.lime : FieldColors.mint,
                child: Icon(icon, color: FieldColors.ink)),
            title: Text(title,
                style: TextStyle(fontWeight: FontWeight.w800, color: ink)),
            subtitle: Text(subtitle,
                style: TextStyle(
                    color: primary ? Colors.white70 : FieldColors.muted)),
            trailing: Icon(Icons.arrow_forward,
                color: primary ? FieldColors.lime : FieldColors.forest)));
  }

  @override
  Widget build(BuildContext context) {
    if (buyer) {
      return BuyerDirectory(
          onExit: () => setState(() => buyer = false), onStaff: widget.onStaff);
    }
    final tour = step < 3;
    final slide = _slides[tour ? step : 1];
    final height = MediaQuery.sizeOf(context).height;
    return Scaffold(
        body: SafeArea(
            child: ListView(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 24),
                children: [
          ClipRRect(
              borderRadius: BorderRadius.circular(32),
              child: Stack(children: [
                SizedBox(
                    height: (height * (tour ? 0.49 : 0.42)).clamp(275.0, 480.0),
                    width: double.infinity,
                    child: AnimatedSwitcher(
                        duration: Duration(
                            milliseconds:
                                MediaQuery.disableAnimationsOf(context)
                                    ? 0
                                    : 320),
                        layoutBuilder: (current, previous) => Stack(
                                fit: StackFit.expand,
                                children: [
                                  ...previous,
                                  if (current != null) current
                                ]),
                        child: Image.asset('assets/${_photos[slide.$1]}',
                            key: ValueKey(step),
                            fit: BoxFit.cover,
                            excludeFromSemantics: true))),
                Positioned.fill(
                    child: DecoratedBox(
                        decoration: BoxDecoration(
                            gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: tour
                                    ? [Colors.transparent, Colors.black45]
                                    : [
                                        FieldColors.ink.withValues(alpha: .62),
                                        FieldColors.ink
                                      ])))),
                if (tour) ...[
                  Positioned(
                      top: 12,
                      right: 12,
                      child: FilledButton.tonal(
                          onPressed: welcome, child: const Text('Skip'))),
                  Positioned(
                      bottom: 18,
                      left: 18,
                      child: Chip(
                          backgroundColor: FieldColors.lime,
                          label: Text('${step + 1} · ${slide.$2}')))
                ] else ...[
                  Positioned(
                      top: 20,
                      left: 20,
                      child: Row(children: [
                        Image.asset('assets/logo.png', height: 38),
                        const SizedBox(width: 10),
                        const Text('SproutSync',
                            style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 20,
                                color: Colors.white))
                      ])),
                  const Positioned(
                      left: 22,
                      bottom: 24,
                      right: 22,
                      child: Text.rich(
                          TextSpan(children: [
                            TextSpan(text: 'Fresh sprouts,\n'),
                            TextSpan(
                                text: 'closer to you.',
                                style: TextStyle(
                                    color: FieldColors.lime,
                                    fontStyle: FontStyle.italic,
                                    fontWeight: FontWeight.w500))
                          ]),
                          style: TextStyle(
                              fontFamily: 'Fraunces',
                              fontSize: 33,
                              height: 1.12,
                              fontWeight: FontWeight.w600,
                              color: Colors.white)))
                ]
              ])),
          Padding(
              padding: const EdgeInsets.fromLTRB(10, 24, 10, 0),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: tour
                      ? [
                          Text(slide.$3,
                              style:
                                  Theme.of(context).textTheme.headlineMedium),
                          const SizedBox(height: 10),
                          Text(slide.$4,
                              style: const TextStyle(
                                  fontSize: 16, color: FieldColors.muted)),
                          const SizedBox(height: 32),
                          Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                for (int i = 0; i < 3; i++)
                                  AnimatedContainer(
                                      duration: Duration(
                                          milliseconds:
                                              MediaQuery.disableAnimationsOf(
                                                      context)
                                                  ? 0
                                                  : 180),
                                      width: i == step ? 28 : 8,
                                      height: 8,
                                      margin: const EdgeInsets.all(3),
                                      decoration: BoxDecoration(
                                          color: i == step
                                              ? FieldColors.ink
                                              : const Color(0xffc3cdc5),
                                          borderRadius:
                                              BorderRadius.circular(6)))
                              ]),
                          const SizedBox(height: 20),
                          FilledButton.icon(
                              onPressed: step == 2
                                  ? welcome
                                  : () => setState(() => step++),
                              icon: const Icon(Icons.arrow_forward),
                              iconAlignment: IconAlignment.end,
                              label: Text(step == 2 ? 'Get started' : 'Next'))
                        ]
                      : [
                          const Text('How will you use SproutSync?',
                              style: TextStyle(
                                  color: FieldColors.muted,
                                  fontWeight: FontWeight.w600)),
                          const SizedBox(height: 8),
                          _choice(
                              true,
                              "I'm buying sprouts",
                              'Browse nearby growers without an account.',
                              Icons.shopping_basket_outlined,
                              () => setState(() => buyer = true)),
                          _choice(
                              false,
                              'I grow or check sprouts',
                              'Sign in to your staff workspace.',
                              Icons.spa_outlined,
                              widget.onStaff),
                          TextButton(
                              onPressed: widget.onStaff,
                              child: const Text('Administrator sign in'))
                        ]))
        ])));
  }
}

/// Directory browsing only reads the public projection. Favorites stay local.
class BuyerDirectory extends StatefulWidget {
  /// A directory reader can be provided for offline widget tests.
  const BuyerDirectory(
      {super.key, required this.onExit, required this.onStaff, this.fetch});

  /// Return to role selection.
  final VoidCallback onExit;

  /// Open staff access.
  final VoidCallback onStaff;

  /// Retrieves one authorized page.
  final Future<List<FieldRecord>> Function(int offset)? fetch;
  @override
  State<BuyerDirectory> createState() => _BuyerDirectoryState();
}

class _BuyerDirectoryState extends State<BuyerDirectory> {
  int tab = 0;
  List<FieldRecord> stores = [];
  Set<String> saved = {};
  bool loading = true,
      more = false,
      failed = false,
      available = false,
      writing = false;
  String query = '';
  final search = TextEditingController();
  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      if (mounted) {
        setState(
            () => saved = (prefs.getStringList('savedStores') ?? []).toSet());
      }
    });
    load();
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> load({bool append = false}) async {
    setState(() {
      loading = true;
      failed = false;
    });
    try {
      final offset = append ? stores.length : 0;
      final rows = await (widget.fetch?.call(offset) ?? _read(offset))
          .timeout(const Duration(seconds: 12));
      if (rows.any((r) =>
          r['id'] is! String ||
          r['store_name'] is! String ||
          r['price_per_kg'] is! num ||
          r['min_order_kg'] is! num ||
          !_photos.containsKey(r['photo_key']) ||
          !['available', 'limited', 'sold_out'].contains(r['availability']))) {
        throw const FormatException();
      }
      if (mounted) {
        setState(() {
          stores = {
            for (final row in [if (append) ...stores, ...rows]) row['id']: row
          }.values.toList();
          more = rows.length == 100;
        });
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<List<FieldRecord>> _read(int offset) async {
    final data = await Supabase.instance.client.rpc('public_store_directory',
        params: {'page_limit': 100, 'page_offset': offset});
    return (data as List).cast<FieldRecord>();
  }

  void message(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  Future<void> toggle(String id) async {
    if (writing) return;
    writing = true;
    final next = {...saved};
    if (!next.remove(id)) next.add(id);
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!await prefs.setStringList('savedStores', next.toList())) {
        throw const FormatException();
      }
      if (mounted) setState(() => saved = next);
    } catch (_) {
      message('Could not save this change on your phone.');
    } finally {
      writing = false;
    }
  }

  String _stock(FieldRecord s) => const {
        'available': 'Available',
        'limited': 'Limited',
        'sold_out': 'Sold out'
      }[s['availability']]!;
  String _price(FieldRecord s) =>
      '₱${(s["price_per_kg"] as num).toStringAsFixed(2)}/kg';
  String _rating(FieldRecord s) => s['rating_average'] == null
      ? 'No ratings yet'
      : '★ ${s["rating_average"]} · ${s["rating_count"]} reviews';
  Future<void> details(FieldRecord store) async {
    final phone =
        '${store["contact_phone"] ?? ""}'.replaceAll(RegExp(r'[\s()-]'), '');
    final email = '${store["contact_email"] ?? ""}'.trim();
    final contacts = <String, Uri>{
      if (RegExp(r'^\+?\d{7,15}$').hasMatch(phone)) ...{
        'Call': Uri(scheme: 'tel', path: phone),
        'Message': Uri(scheme: 'sms', path: phone)
      },
      if (RegExp(r'^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$').hasMatch(email))
        'Email': Uri(scheme: 'mailto', path: email)
    };
    await showModalBottomSheet<void>(
        context: context,
        useSafeArea: true,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (ctx) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(22, 0, 22, 28),
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ClipRRect(
                      borderRadius: BorderRadius.circular(24),
                      child: Image.asset(
                          'assets/${_photos[store["photo_key"]]}',
                          height: 190,
                          fit: BoxFit.cover)),
                  const SizedBox(height: 18),
                  Text(store['store_name'],
                      style: Theme.of(ctx).textTheme.headlineMedium),
                  Text(
                      '${_stock(store)} · ${_price(store)} · ${_rating(store)}'),
                  if (store['under_review'] == true)
                    const FieldNotice(
                        title: 'Under review',
                        message:
                            'Confirm stock and pickup details with the grower.',
                        warning: true),
                  const SizedBox(height: 16),
                  Text('${store["description"] ?? ""}'),
                  ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.place_outlined),
                      title: Text('${store["pickup"]}, ${store["city"]}'),
                      subtitle: Text('${store["hours"] ?? ""}')),
                  Text('Minimum order · ${store["min_order_kg"]} kg'),
                  const SizedBox(height: 18),
                  if (contacts.isEmpty)
                    const Text('No public contact details available.'),
                  for (final entry in contacts.entries)
                    Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: OutlinedButton(
                            onPressed: () async {
                              try {
                                if (await launchUrl(entry.value,
                                    mode: LaunchMode.externalApplication)) {
                                  return;
                                }
                              } catch (_) {}
                              if (ctx.mounted) {
                                Navigator.pop(ctx);
                                message(
                                    'No compatible app. Contact ${entry.value.path}');
                              }
                            },
                            child: Text('${entry.key} ${entry.value.path}'))),
                  const Text(
                      'Arrange pickup and payment directly with the grower. Photos illustrate the product.',
                      style: TextStyle(color: FieldColors.muted)),
                  TextButton(
                      onPressed: () {
                        Navigator.pop(ctx);
                        _report(store);
                      },
                      child: const Text('Report listing'))
                ])));
  }

  Future<void> _report(FieldRecord store) async {
    final api = WorkflowApi(() => null);
    if (!api.configured) {
      api.close();
      message('Use the website to report this listing.');
      return;
    }
    final form = GlobalKey<FormState>();
    String reason = 'Incorrect listing', details = '', problem = '';
    bool busy = false;
    await showDialog<void>(
        context: context,
        builder: (ctx) => StatefulBuilder(
            builder: (ctx, change) => PopScope(
                canPop: !busy,
                child: AlertDialog(
                    title: const Text('Report listing'),
                    content: SingleChildScrollView(
                        child: Form(
                            key: form,
                            child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  DropdownButtonFormField<String>(
                                      initialValue: reason,
                                      isExpanded: true,
                                      items: [
                                        for (final value in [
                                          'Incorrect listing',
                                          'Contact issue',
                                          'Safety concern',
                                          'Other'
                                        ])
                                          DropdownMenuItem(
                                              value: value, child: Text(value))
                                      ],
                                      onChanged: (v) => reason = v!),
                                  TextFormField(
                                      maxLines: 4,
                                      maxLength: 500,
                                      decoration: const InputDecoration(
                                          labelText: 'What happened?'),
                                      validator: (s) =>
                                          (s ?? '').trim().length < 15
                                              ? 'Enter at least 15 characters'
                                              : null,
                                      onChanged: (s) => details = s.trim()),
                                  if (problem.isNotEmpty)
                                    Text(problem,
                                        style: const TextStyle(
                                            color: FieldColors.danger))
                                ]))),
                    actions: [
                      TextButton(
                          onPressed: busy ? null : () => Navigator.pop(ctx),
                          child: const Text('Cancel')),
                      TextButton(
                          onPressed: busy
                              ? null
                              : () async {
                                  if (!form.currentState!.validate()) return;
                                  change(() => busy = true);
                                  try {
                                    await api.report(
                                        store['id'], reason, details);
                                    if (ctx.mounted) Navigator.pop(ctx);
                                    message('Report received for review.');
                                  } on WorkflowFailure catch (e) {
                                    if (ctx.mounted) {
                                      change(() {
                                        busy = false;
                                        problem = e.message;
                                      });
                                    }
                                  }
                                },
                          child: Text(busy ? 'Sending…' : 'Send report'))
                    ]))));
    api.close();
  }

  @override
  Widget build(BuildContext context) {
    final list = stores
        .where((s) => tab == 2
            ? saved.contains(s['id'])
            : tab != 1 ||
                ('${s["store_name"]} ${s["city"]}'
                        .toLowerCase()
                        .contains(query.toLowerCase()) &&
                    (!available || s['availability'] != 'sold_out')))
        .toList();
    return PopScope(
        canPop: false,
        onPopInvokedWithResult: (popped, result) {
          if (!popped) widget.onExit();
        },
        child: Scaffold(
            appBar: AppBar(
                leading: BackButton(onPressed: widget.onExit),
                title: const Text('SproutSync'),
                actions: [
                  IconButton(
                      onPressed: loading ? null : load,
                      tooltip: 'Refresh growers',
                      icon: const Icon(Icons.refresh))
                ]),
            body: SafeArea(
                child: RefreshIndicator(
                    onRefresh: load,
                    child: ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(18, 10, 18, 24),
                        children: [
                          Text(
                              [
                                'Fresh sprouts near you',
                                'Find a grower',
                                'Saved growers',
                                'Buyer account'
                              ][tab],
                              style:
                                  Theme.of(context).textTheme.headlineMedium),
                          const SizedBox(height: 16),
                          if (tab == 3) ...[
                            const FieldNotice(
                                title: 'Browsing as a guest',
                                message:
                                    'Saved growers stay on this phone. Contact sellers directly to confirm availability and pickup.'),
                            FilledButton(
                                onPressed: widget.onStaff,
                                child: const Text('Staff sign in')),
                            TextButton(
                                onPressed: widget.onExit,
                                child:
                                    const Text('Change how I use SproutSync'))
                          ] else ...[
                            if (tab == 1) ...[
                              TextField(
                                  controller: search,
                                  decoration: const InputDecoration(
                                      prefixIcon: Icon(Icons.search),
                                      labelText: 'Grower or city'),
                                  onChanged: (v) =>
                                      setState(() => query = v.trim())),
                              SwitchListTile(
                                  title: const Text('In stock only'),
                                  value: available,
                                  onChanged: (v) =>
                                      setState(() => available = v))
                            ],
                            if (loading) const LinearProgressIndicator(),
                            if (failed)
                              FieldNotice(
                                  title: 'Cannot refresh growers',
                                  message:
                                      'Check your connection before contacting a grower.',
                                  warning: true,
                                  onRetry: load),
                            if (!failed && !loading && list.isEmpty)
                              FieldNotice(
                                  title: tab == 2
                                      ? 'No saved growers here'
                                      : 'No growers found',
                                  message: tab == 2
                                      ? 'Tap a heart to save a grower.'
                                      : 'Try another city or check back later.'),
                            for (final store in list)
                              Card(
                                  clipBehavior: Clip.antiAlias,
                                  child: InkWell(
                                      onTap:
                                          failed ? null : () => details(store),
                                      child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                            if (tab == 0)
                                              Image.asset(
                                                  'assets/${_photos[store["photo_key"]]}',
                                                  height: 170,
                                                  fit: BoxFit.cover),
                                            ListTile(
                                                title: Text(store['store_name'],
                                                    style: const TextStyle(
                                                        fontWeight:
                                                            FontWeight.w800)),
                                                subtitle: Text(
                                                    '${store["city"]} · ${_stock(store)}\n${_price(store)} · ${_rating(store)}'),
                                                trailing: IconButton(
                                                    tooltip: saved.contains(
                                                            store['id'])
                                                        ? 'Remove from saved'
                                                        : 'Save grower',
                                                    onPressed: () =>
                                                        toggle(store['id']),
                                                    icon: Icon(
                                                        saved.contains(
                                                                store['id'])
                                                            ? Icons.favorite
                                                            : Icons
                                                                .favorite_border,
                                                        color: FieldColors
                                                            .forest))),
                                            if (store['under_review'] == true)
                                              const Padding(
                                                  padding: EdgeInsets.all(12),
                                                  child: Text('Under review',
                                                      style: TextStyle(
                                                          color: FieldColors
                                                              .amber)))
                                          ]))),
                            if (more)
                              OutlinedButton(
                                  onPressed:
                                      loading ? null : () => load(append: true),
                                  child: const Text('Load more growers'))
                          ]
                        ]))),
            bottomNavigationBar: FieldNav(
                index: tab,
                onPick: (i) => setState(() => tab = i),
                items: const [
                  ('Home', Icons.home_outlined),
                  ('Search', Icons.search),
                  ('Saved', Icons.favorite_outline),
                  ('Account', Icons.person_outline)
                ])));
  }
}
