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
    'growing',
    'Grow and review',
    'Manage each tray from seed to harvest',
    'Sign in to check a chamber, update a batch or review a sample.'
  ),
  (
    'market',
    'Buy locally',
    'Find fresh sprouts near you',
    'Browse growers without an account. Compare prices and contact the grower to arrange pickup.'
  ),
];

/// Show the introduction once per installation, including for existing users
/// who already dismissed the earlier tour.
class WelcomeFlow extends StatefulWidget {
  /// [child] is the signed-out entry. Active sessions bypass this flow.
  const WelcomeFlow({super.key, required this.child});

  /// Content displayed after the tour.
  final Widget child;

  @override
  State<WelcomeFlow> createState() => _WelcomeFlowState();
}

class _WelcomeFlowState extends State<WelcomeFlow> {
  int step = 0;
  bool? showTour;

  @override
  void initState() {
    super.initState();
    checkFirstLaunch();
  }

  Future<void> checkFirstLaunch() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      final first = prefs.getBool('welcomeSeen') != true;
      setState(() => showTour = first);
      // A person who closes the app midway should not be trapped in a tour.
      if (first) await prefs.setBool('welcomeSeen', true);
    } catch (_) {
      // Optional preferences must never block access to sign-in.
      if (mounted && showTour == null) setState(() => showTour = false);
    }
  }

  void finish() => setState(() => showTour = false);

  @override
  Widget build(BuildContext context) {
    if (showTour == null) {
      return const Scaffold(
          body: Center(
              child: CircularProgressIndicator(
                  semanticsLabel: 'Opening SproutSync')));
    }
    if (showTour == false) return widget.child;
    final slide = _slides[step];
    final last = step == _slides.length - 1;
    final duration = Duration(
        milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 180);
    return Scaffold(
        body: SafeArea(
            child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                children: [
          Row(children: [
            Image.asset('assets/logo.png', height: 36),
            const SizedBox(width: 8),
            const Expanded(
                child: Text('SproutSync',
                    style:
                        TextStyle(fontWeight: FontWeight.w800, fontSize: 19))),
            if (!last) TextButton(onPressed: finish, child: const Text('Skip')),
          ]),
          const SizedBox(height: 12),
          ClipRRect(
              borderRadius: BorderRadius.circular(28),
              child: SizedBox(
                  height: (MediaQuery.sizeOf(context).height * .39)
                      .clamp(180.0, 420.0),
                  child: AnimatedSwitcher(
                      duration: duration,
                      layoutBuilder: (current, previous) => Stack(
                              fit: StackFit.expand,
                              children: [
                                ...previous,
                                if (current != null) current
                              ]),
                      child: Image.asset('assets/${_photos[slide.$1]}',
                          key: ValueKey(step),
                          fit: BoxFit.cover,
                          excludeFromSemantics: true)))),
          const SizedBox(height: 22),
          Text('${step + 1} of ${_slides.length}   ·   ${slide.$2}',
              style: const TextStyle(
                  fontWeight: FontWeight.w700, color: FieldColors.forest)),
          const SizedBox(height: 8),
          Semantics(
              liveRegion: true,
              header: true,
              child: Text(slide.$3,
                  style: Theme.of(context).textTheme.headlineMedium)),
          const SizedBox(height: 10),
          Text(slide.$4,
              style: const TextStyle(fontSize: 16, color: FieldColors.muted)),
          const SizedBox(height: 24),
          FilledButton.icon(
              onPressed: last ? finish : () => setState(() => step++),
              icon: const Icon(Icons.arrow_forward),
              iconAlignment: IconAlignment.end,
              label: Text(last ? 'Get started' : 'Next')),
        ])));
  }
}

/// Directory browsing only reads the public projection. Favorites stay local.
class BuyerDirectory extends StatefulWidget {
  /// A directory reader can be provided for offline widget tests.
  const BuyerDirectory({super.key, required this.onExit, this.fetch});

  /// Return to the sign-in page.
  final VoidCallback onExit;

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
        .where((s) => tab == 1
            ? saved.contains(s['id'])
            : ('${s["store_name"]} ${s["city"]}'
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
                          Text(tab == 0 ? 'Find a grower' : 'Saved growers',
                              style:
                                  Theme.of(context).textTheme.headlineMedium),
                          const SizedBox(height: 12),
                          if (tab == 0) ...[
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
                                onChanged: (v) => setState(() => available = v))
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
                                title: tab == 1
                                    ? 'No saved growers here'
                                    : 'No growers found',
                                message: tab == 1
                                    ? 'Tap a heart to save a grower.'
                                    : 'Try another city or check back later.'),
                          for (final store in list)
                            Card(
                                clipBehavior: Clip.antiAlias,
                                child: InkWell(
                                    onTap: failed ? null : () => details(store),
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
                                                  tooltip: saved
                                                          .contains(store['id'])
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
                                                      color:
                                                          FieldColors.forest))),
                                          if (store['under_review'] == true)
                                            const Padding(
                                                padding: EdgeInsets.all(12),
                                                child: Text('Under review',
                                                    style: TextStyle(
                                                        color:
                                                            FieldColors.amber)))
                                        ]))),
                          if (more && !failed)
                            OutlinedButton(
                                onPressed:
                                    loading ? null : () => load(append: true),
                                child: const Text('Load more growers')),
                        ]))),
            bottomNavigationBar: FieldNav(
                index: tab,
                onPick: (i) => setState(() => tab = i),
                items: const [
                  ('Growers', Icons.storefront_outlined),
                  ('Saved', Icons.favorite_outline),
                ])));
  }
}
