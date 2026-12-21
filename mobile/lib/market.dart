import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'field_widgets.dart';
import 'field_data.dart';
import 'entry_views.dart';
import 'workflow_api.dart';

// Keep a small set of decode sizes so a scrolling list reuses each photo.
int _photoWidth(BuildContext context, {bool thumbnail = false}) {
  final ratio = MediaQuery.devicePixelRatioOf(context);
  if (thumbnail) return ratio <= 2 ? 160 : 240;
  return ratio <= 2 ? 720 : 1080;
}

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
    'Quality ratings come from independent evaluators — not the grower.'
  ),
  (
    'packed',
    'Connect',
    'Message the grower, pay at pickup',
    'No cart and no online payment. You deal with the grower directly.'
  ),
];

/// Show the introduction once per installation, including for existing users
/// who already dismissed the earlier tour.
class WelcomeFlow extends StatefulWidget {
  /// [builder] provides the signed-out entry. Active sessions bypass this flow.
  const WelcomeFlow({super.key, required this.builder, this.skipIntro = false});

  /// Ended sessions already have a known returning user.
  final bool skipIntro;

  /// Let someone who upgraded or skipped the introduction replay it on demand.
  static void replay(BuildContext context) {
    context.findAncestorStateOfType<_WelcomeFlowState>()?.replay();
  }

  /// Content displayed after the tour.
  final Widget Function(bool firstVisit) builder;

  @override
  State<WelcomeFlow> createState() => _WelcomeFlowState();
}

class _WelcomeFlowState extends State<WelcomeFlow> {
  int step = 0;
  bool? showTour;
  bool firstVisit = false;

  @override
  void initState() {
    super.initState();
    if (widget.skipIntro) {
      showTour = false;
    } else {
      checkFirstLaunch();
    }
  }

  void replay() => setState(() {
        replaying = true;
        step = 0;
        showTour = true;
      });

  Future<void> checkFirstLaunch() async {
    try {
      final prefs = await SharedPreferences.getInstance()
          .timeout(const Duration(seconds: 3));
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

  bool replaying = false;
  int warmed = -1;
  void advance(int direction) {
    final next = step + direction;
    if (next < 0 || next >= _slides.length) return;
    setState(() => step = next);
  }

  void finish() => setState(() {
        firstVisit = !replaying;
        replaying = false;
        showTour = false;
      });

  @override
  Widget build(BuildContext context) {
    if (showTour == null) {
      return const Scaffold(
          body: Center(
              child: CircularProgressIndicator(
                  semanticsLabel: 'Opening SproutSync')));
    }
    if (showTour == false) return widget.builder(firstVisit);
    final last = step == _slides.length - 1;
    if (!last && warmed != step) {
      warmed = step;
      final next = step + 1;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || showTour != true || step + 1 != next) return;
        precacheImage(
            ResizeImage(AssetImage('assets/${_photos[_slides[next].$1]}'),
                width: _photoWidth(context)),
            context);
      });
    }
    final slide = _slides[step];
    final duration = Duration(
        milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 180);
    return Scaffold(
      body: SafeArea(child: LayoutBuilder(builder: (context, constraints) {
        final photoHeight = ((constraints.maxWidth - 24) * 1.075)
            .clamp(160.0, (constraints.maxHeight * .54).clamp(160.0, 480.0));
        return GestureDetector(
            onHorizontalDragEnd: (details) {
              final speed = details.primaryVelocity ?? 0;
              if (speed.abs() > 180) advance(speed < 0 ? 1 : -1);
            },
            child: SingleChildScrollView(
                child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Padding(
                              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                              child: ClipRRect(
                                  borderRadius: BorderRadius.circular(32),
                                  child: SizedBox(
                                      height: photoHeight,
                                      child: Stack(
                                          fit: StackFit.expand,
                                          children: [
                                            AnimatedSwitcher(
                                                duration: duration,
                                                layoutBuilder: (current,
                                                        previous) =>
                                                    Stack(
                                                        fit: StackFit.expand,
                                                        children: [
                                                          ...previous,
                                                          if (current != null)
                                                            current
                                                        ]),
                                                transitionBuilder: (child,
                                                        animation) =>
                                                    FadeTransition(
                                                        opacity: animation,
                                                        child: RepaintBoundary(
                                                            child: child)),
                                                child: Image.asset(
                                                    'assets/${_photos[slide.$1]}',
                                                    cacheWidth:
                                                        _photoWidth(context),
                                                    key: ValueKey(step),
                                                    fit: BoxFit.cover,
                                                    excludeFromSemantics:
                                                        true)),
                                            const DecoratedBox(
                                                decoration: BoxDecoration(
                                                    gradient: LinearGradient(
                                                        begin:
                                                            Alignment.topCenter,
                                                        end: Alignment
                                                            .bottomCenter,
                                                        colors: [
                                                  Colors.transparent,
                                                  Colors.transparent,
                                                  Color(0xb30e2a20)
                                                ]))),
                                            Positioned(
                                                top: 12,
                                                right: 12,
                                                child: TextButton(
                                                    onPressed: finish,
                                                    style: TextButton.styleFrom(
                                                        minimumSize: const Size(
                                                            60, 44),
                                                        padding: const EdgeInsets
                                                            .symmetric(
                                                            horizontal: 10),
                                                        textStyle:
                                                            const TextStyle(
                                                                fontSize: 12,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w600),
                                                        backgroundColor:
                                                            Colors.white,
                                                        foregroundColor:
                                                            FieldColors.ink),
                                                    child: const Text('Skip'))),
                                            Positioned(
                                                left: 16,
                                                bottom: 16,
                                                right: 16,
                                                child: Align(
                                                    alignment:
                                                        Alignment.centerLeft,
                                                    child: DecoratedBox(
                                                        decoration: BoxDecoration(
                                                            color: FieldColors
                                                                .lime,
                                                            borderRadius:
                                                                BorderRadius.circular(
                                                                    30)),
                                                        child: Padding(
                                                            padding: const EdgeInsets
                                                                .symmetric(
                                                                horizontal: 12,
                                                                vertical: 5),
                                                            child: Text(
                                                                '${step + 1} · ${slide.$2}',
                                                                style: const TextStyle(
                                                                    fontWeight:
                                                                        FontWeight.w700,
                                                                    fontSize: 11,
                                                                    color: FieldColors.ink)))))),
                                          ])))),
                          Padding(
                              padding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
                              child: Semantics(
                                  liveRegion: true,
                                  header: true,
                                  child: Text(slide.$3,
                                      style: Theme.of(context)
                                          .textTheme
                                          .headlineMedium
                                          ?.copyWith(
                                              height: 1.08,
                                              fontSize: 30,
                                              fontWeight: FontWeight.w600)))),
                          Padding(
                              padding: const EdgeInsets.fromLTRB(24, 10, 24, 0),
                              child: Text(slide.$4,
                                  style: const TextStyle(
                                      height: 1.5,
                                      fontSize: 15,
                                      color: FieldColors.muted))),
                        ]),
                    Padding(
                        padding: const EdgeInsets.fromLTRB(24, 26, 24, 24),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Semantics(
                                  label:
                                      'Step ${step + 1} of ${_slides.length}',
                                  child: Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        for (var i = 0; i < _slides.length; i++)
                                          AnimatedContainer(
                                              duration: duration,
                                              height: 8,
                                              width: i == step ? 28 : 8,
                                              margin:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 3),
                                              decoration: BoxDecoration(
                                                  color: i == step
                                                      ? FieldColors.ink
                                                      : const Color(0xffc3cdc5),
                                                  borderRadius:
                                                      BorderRadius.circular(
                                                          8))),
                                      ])),
                              const SizedBox(height: 20),
                              FilledButton.icon(
                                  onPressed: last ? finish : () => advance(1),
                                  icon: const Icon(Icons.arrow_forward),
                                  iconAlignment: IconAlignment.end,
                                  label: Text(last ? 'Get started' : 'Next')),
                            ])),
                  ]),
            )));
      })),
    );
  }
}

/// Directory browsing only reads the public projection. Favorites stay local.
class BuyerDirectory extends StatefulWidget {
  /// A directory reader can be provided for offline widget tests.
  const BuyerDirectory(
      {super.key, required this.onExit, this.onSignIn, this.fetch});

  /// Return to the sign-in page.
  final VoidCallback onExit;

  /// Starts staff sign-in from the guest account tab.
  final VoidCallback? onSignIn;

  /// Retrieves one authorized page.
  final Future<List<FieldRecord>> Function(int offset)? fetch;
  @override
  State<BuyerDirectory> createState() => _BuyerDirectoryState();
}

class _BuyerDirectoryState extends State<BuyerDirectory> {
  int tab = 0;
  List<FieldRecord> stores = [];
  Set<String> saved = {};
  bool loading = false, more = false, failed = false, writing = false;
  int nextOffset = 0;
  bool retryAppend = false;
  bool get missingSaved =>
      saved.isNotEmpty &&
      !stores.map((row) => row['id']).toSet().containsAll(saved);
  String query = '';
  final search = TextEditingController();
  @override
  void initState() {
    super.initState();
    restoreSaved();
    load();
  }

  Future<void> restoreSaved() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted || writing) return;
      setState(
          () => saved = (prefs.getStringList('savedStores') ?? []).toSet());
      if (tab == 2 && more && missingSaved) load(append: true);
    } catch (_) {
      message('Saved growers could not be loaded on this device.');
    }
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> load({bool append = false}) async {
    if (loading) return;
    setState(() {
      loading = true;
      failed = false;
    });
    var continuing = append;
    try {
      // A saved grower may be several pages away. Bound each lookup to avoid
      // draining a phone's data plan when a listing has been withdrawn.
      for (var page = 0; page < 3; page++) {
        final offset = continuing ? nextOffset : 0;
        final rows = await (widget.fetch?.call(offset) ?? _read(offset))
            .timeout(const Duration(seconds: 12));
        if (!mounted) return;
        if (rows.any((r) =>
            r['id'] is! String ||
            r['store_name'] is! String ||
            r['price_per_kg'] is! num ||
            r['min_order_kg'] is! num ||
            (r['rating_average'] != null && r['rating_average'] is! num) ||
            !_photos.containsKey(r['photo_key']) ||
            !['available', 'limited', 'sold_out']
                .contains(r['availability']))) {
          throw const FormatException();
        }
        final merged = <String, FieldRecord>{
          if (continuing)
            for (final row in stores) row['id']: row,
          for (final row in rows) row['id']: row
        };
        if (continuing &&
            rows.length == 100 &&
            merged.length == stores.length) {
          throw const FormatException();
        }
        setState(() {
          stores = merged.values.toList();
          nextOffset = offset + rows.length;
          more = rows.length == 100;
          if (!stores.any((row) => row['city'] == city)) city = '';
        });
        if (tab != 2 || !more || !missingSaved) break;
        continuing = true;
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          failed = true;
          retryAppend = continuing;
        });
      }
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
                          cacheWidth: _photoWidth(ctx),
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
                  if (harvest(store) case final date?)
                    Text(
                        'Next harvest · ${MaterialLocalizations.of(ctx).formatMediumDate(date.toLocal())}'),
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

  String homeFilter = 'All', stock = 'All', city = '', order = 'Top rated';

  void pick(int next) {
    FocusScope.of(context).unfocus();
    setState(() => tab = next);
    if (next == 2 && more && missingSaved && !failed) load(append: true);
  }

  void clearFilters() {
    FocusScope.of(context).unfocus();
    search.clear();
    setState(() {
      query = '';
      city = '';
      stock = 'All';
      homeFilter = 'All';
      order = 'Top rated';
    });
  }

  void buyingHelp() => showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      builder: (ctx) => const SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(22, 0, 22, 30),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Buying from a grower', style: entryTitle),
            SizedBox(height: 16),
            Text(
                'Compare the price per kilogram, minimum order and pickup location. A heart saves the listing on this phone.'),
            SizedBox(height: 12),
            Text(
                'Contact the grower to confirm stock and agree on pickup. SproutSync does not collect payments.'),
            SizedBox(height: 12),
            Text(
                'Quality ratings come from independent checks. Open a grower and select Report listing to flag incorrect details.')
          ])));

  num rating(FieldRecord row) => (row['rating_average'] as num?) ?? -1;
  bool inStock(FieldRecord row) => row['availability'] != 'sold_out';
  DateTime? harvest(FieldRecord row) =>
      DateTime.tryParse('${row['next_harvest_at']}');

  List<FieldRecord> matching() {
    final term = query.trim().toLowerCase();
    final rows = stores.where((row) {
      if (tab == 2) return saved.contains(row['id']);
      if (tab == 0) {
        return homeFilter == 'All' ||
            (homeFilter == 'In stock' ? inStock(row) : rating(row) >= 4);
      }
      return (stock == 'All' || _stock(row) == stock) &&
          (city.isEmpty || row['city'] == city) &&
          ['store_name', 'city', 'id', 'pickup']
              .any((key) => '${row[key] ?? ''}'.toLowerCase().contains(term));
    }).toList();
    if (tab == 1 || homeFilter == 'Top rated' && tab == 0) {
      rows.sort((a, b) {
        if (tab == 0 || order == 'Top rated') {
          return rating(b).compareTo(rating(a));
        }
        if (order == 'Lowest price') {
          return (a['price_per_kg'] as num).compareTo(b['price_per_kg'] as num);
        }
        final x = harvest(a), y = harvest(b);
        if (x == null) return y == null ? 0 : 1;
        return y == null ? -1 : x.compareTo(y);
      });
    }
    return rows;
  }

  Widget favorite(FieldRecord row) {
    final active = saved.contains(row['id']);
    return IconButton.filledTonal(
        tooltip: active ? 'Remove saved grower' : 'Save grower',
        style: IconButton.styleFrom(
            backgroundColor: FieldColors.canvas,
            foregroundColor: active ? FieldColors.forest : FieldColors.muted),
        onPressed: () => toggle(row['id']),
        icon: Icon(active ? Icons.favorite : Icons.favorite_outline, size: 19));
  }

  Widget listing(FieldRecord row, bool feature) {
    final image = Image.asset('assets/${_photos[row['photo_key']]}',
        fit: BoxFit.cover,
        cacheWidth: _photoWidth(context, thumbnail: !feature),
        width: feature ? double.infinity : 76,
        height: feature ? 200 : 76);
    final tags = Wrap(spacing: 5, runSpacing: 4, children: [
      FieldTag(_stock(row),
          color: inStock(row) ? FieldColors.forest : FieldColors.danger),
      if (row['under_review'] == true)
        const FieldTag('Under review', color: FieldColors.amber)
    ]);
    final info =
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (feature)
        const Row(children: [
          Icon(Icons.verified_outlined, size: 14, color: FieldColors.forest),
          SizedBox(width: 5),
          Text('Approved grower',
              style: TextStyle(
                  color: FieldColors.forest,
                  fontSize: 12,
                  fontWeight: FontWeight.w600))
        ]),
      Text(row['store_name'],
          style: TextStyle(
              fontSize: feature ? 17 : 14, fontWeight: FontWeight.w800)),
      Text('${row["city"] ?? ""} · ${row["pickup"] ?? ""}',
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 12, color: FieldColors.muted)),
      const SizedBox(height: 5),
      Text(_rating(row),
          style: const TextStyle(fontSize: 12, color: FieldColors.forest)),
      const SizedBox(height: 4),
      Wrap(
          spacing: 6,
          runSpacing: 5,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(_price(row),
                style: const TextStyle(
                    color: FieldColors.forest,
                    fontSize: 15,
                    fontWeight: FontWeight.w800)),
            if (!feature) tags
          ])
    ]);
    return Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
            onTap: () => details(row),
            child: feature
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                        Stack(children: [
                          image,
                          Positioned(left: 12, right: 62, top: 14, child: tags),
                          Positioned(top: 6, right: 6, child: favorite(row))
                        ]),
                        Padding(padding: const EdgeInsets.all(16), child: info),
                      ])
                : Padding(
                    padding: const EdgeInsets.fromLTRB(12, 12, 4, 12),
                    child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ClipRRect(
                              borderRadius: BorderRadius.circular(15),
                              child: image),
                          const SizedBox(width: 10),
                          Expanded(child: info),
                          favorite(row)
                        ]))));
  }

  Widget filters(
          List<String> options, String selected, ValueChanged<String> choose) =>
      Wrap(spacing: 6, runSpacing: 2, children: [
        for (final label in options)
          ChoiceChip(
              label: Text(label),
              showCheckmark: false,
              selected: label == selected,
              onSelected: (_) => choose(label),
              selectedColor: FieldColors.ink,
              backgroundColor: Colors.white,
              shape: const StadiumBorder(),
              side: const BorderSide(color: Color(0xffdce5df)),
              padding: const EdgeInsets.symmetric(horizontal: 5),
              labelStyle: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: label == selected ? Colors.white : FieldColors.ink))
      ]);

  Widget select(String label, String value, List<String> choices,
          ValueChanged<String> change) =>
      Expanded(
          child: Semantics(
              label: label,
              child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xffdce5df))),
                  child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                          isExpanded: true,
                          value: value,
                          items: [
                            for (final option in choices)
                              DropdownMenuItem(
                                  value: option,
                                  child: Text(
                                      option.isEmpty ? 'All cities' : option,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 13)))
                          ],
                          onChanged: (v) {
                            if (v != null) change(v);
                          })))));
  Widget header() {
    final rated = stores.where((s) => rating(s) >= 0).toList();
    final average = rated.isEmpty
        ? '—'
        : (rated.fold<num>(0, (sum, s) => sum + rating(s)) / rated.length)
            .toStringAsFixed(1);
    final known = !(loading || failed) || stores.isNotEmpty;
    return MarketHero(buyer: true, help: buyingHelp, content: [
      const SizedBox(height: 15),
      SizedBox(
          width: double.infinity,
          child: TextButton.icon(
              onPressed: () => pick(1),
              style: TextButton.styleFrom(
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16)),
                  minimumSize: const Size(0, 48),
                  alignment: Alignment.centerLeft,
                  backgroundColor: Colors.white,
                  foregroundColor: FieldColors.muted,
                  padding: const EdgeInsets.symmetric(horizontal: 16)),
              icon: const Icon(Icons.search, size: 20),
              label: const Text('Search grower or city'))),
      const SizedBox(height: 16),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final stat in [
          ('${stores.length}${more ? "+" : ""}', 'Approved growers'),
          ('${stores.where(inStock).length}', 'In stock'),
          (average, 'Avg. rating')
        ])
          Expanded(
              child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 3),
                  padding:
                      const EdgeInsets.symmetric(vertical: 11, horizontal: 2),
                  decoration: BoxDecoration(
                      color: Colors.white12,
                      borderRadius: BorderRadius.circular(16)),
                  child: Column(children: [
                    Text(known ? stat.$1 : '—',
                        style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 19)),
                    Text(stat.$2,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                            fontSize: 10))
                  ])))
      ])
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final rows = matching();
    final cities = stores
        .map((s) => '${s['city'] ?? ''}')
        .where((v) => v.isNotEmpty)
        .toSet()
        .toList()
      ..sort();
    final account = tab == 3;
    final filtered = tab == 1
        ? query.trim().isNotEmpty || city.isNotEmpty || stock != 'All'
        : tab == 0 && homeFilter != 'All';
    final canLoadMore = more && (tab != 2 || missingSaved);
    final empty = tab == 2
        ? saved.isEmpty
            ? 'No saved growers yet'
            : 'Saved growers unavailable'
        : filtered
            ? 'No growers found'
            : 'No stores published yet';
    return PopScope(
        canPop: false,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) {
            if (tab == 0) {
              widget.onExit();
            } else {
              pick(0);
            }
          }
        },
        child: Scaffold(
            body: SafeArea(
                bottom: false,
                child: RefreshIndicator(
                    onRefresh: () => load(),
                    child: CustomScrollView(
                        key: PageStorageKey('market-$tab'),
                        physics: const AlwaysScrollableScrollPhysics(),
                        keyboardDismissBehavior:
                            ScrollViewKeyboardDismissBehavior.onDrag,
                        slivers: [
                          if (tab == 0) SliverToBoxAdapter(child: header()),
                          SliverToBoxAdapter(
                              child: Padding(
                                  padding:
                                      const EdgeInsets.fromLTRB(16, 12, 16, 24),
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        if (tab == 0) ...[
                                          Row(children: [
                                            const Expanded(
                                                child: Text('Growers near you',
                                                    style: TextStyle(
                                                        fontSize: 16,
                                                        fontWeight:
                                                            FontWeight.w800))),
                                            TextButton(
                                                onPressed: () => pick(1),
                                                child: const Text('See all'))
                                          ]),
                                          filters(
                                              ['All', 'In stock', 'Top rated'],
                                              homeFilter,
                                              (v) => setState(
                                                  () => homeFilter = v)),
                                        ] else ...[
                                          Text(
                                              [
                                                '',
                                                'Search',
                                                'Saved',
                                                'Account'
                                              ][tab],
                                              style: const TextStyle(
                                                  fontSize: 19,
                                                  fontWeight: FontWeight.w800)),
                                          Text(
                                              [
                                                '',
                                                'Approved growers only',
                                                'Kept on this phone only',
                                                'Guest browsing'
                                              ][tab],
                                              style: const TextStyle(
                                                  fontSize: 12,
                                                  color: FieldColors.muted)),
                                          const SizedBox(height: 16)
                                        ],
                                        if (account) ...[
                                          Card(
                                              child: ListTile(
                                                  leading: const Icon(
                                                      Icons.person_outline),
                                                  title: const Text(
                                                      'Browsing as a guest'),
                                                  subtitle: const Text(
                                                      'Save growers on this phone without an account.'))),
                                          ListTile(
                                              leading: const Icon(
                                                  Icons.favorite_outline),
                                              title:
                                                  const Text('Saved growers'),
                                              trailing: Text('${saved.length}'),
                                              onTap: () => pick(2)),
                                          ListTile(
                                              leading: const Icon(
                                                  Icons.help_outline),
                                              title: const Text('Buying help'),
                                              onTap: buyingHelp),
                                          ListTile(
                                              leading:
                                                  const Icon(Icons.arrow_back),
                                              title: const Text(
                                                  'Leave guest browsing'),
                                              onTap: widget.onExit),
                                          const SizedBox(height: 12),
                                          FilledButton(
                                              onPressed: widget.onSignIn ??
                                                  widget.onExit,
                                              child:
                                                  const Text('Staff sign in'))
                                        ] else ...[
                                          if (tab == 1) ...[
                                            TextField(
                                                textInputAction:
                                                    TextInputAction.search,
                                                keyboardType:
                                                    TextInputType.text,
                                                autocorrect: false,
                                                controller: search,
                                                onChanged: (v) =>
                                                    setState(() => query = v),
                                                decoration: InputDecoration(
                                                    prefixIcon: const Icon(
                                                        Icons.search),
                                                    hintText:
                                                        'Grower, city or ID',
                                                    suffixIcon: query.isEmpty
                                                        ? null
                                                        : IconButton(
                                                            tooltip:
                                                                'Clear search',
                                                            onPressed: () {
                                                              search.clear();
                                                              setState(() =>
                                                                  query = '');
                                                            },
                                                            icon: const Icon(
                                                                Icons.close)))),
                                            filters(
                                                [
                                                  'All',
                                                  'Available',
                                                  'Limited',
                                                  'Sold out'
                                                ],
                                                stock,
                                                (v) =>
                                                    setState(() => stock = v)),
                                            Row(children: [
                                              select(
                                                  'City',
                                                  city,
                                                  ['', ...cities],
                                                  (v) =>
                                                      setState(() => city = v)),
                                              const SizedBox(width: 8),
                                              select(
                                                  'Order',
                                                  order,
                                                  [
                                                    'Top rated',
                                                    'Lowest price',
                                                    'Next harvest'
                                                  ],
                                                  (v) =>
                                                      setState(() => order = v))
                                            ]),
                                            const SizedBox(height: 10),
                                            if (!loading && !failed)
                                              Text(
                                                  '${rows.length} ${rows.length == 1 ? "grower" : "growers"} found${more ? " in loaded listings" : ""}',
                                                  style: const TextStyle(
                                                      fontSize: 12,
                                                      color: FieldColors.muted))
                                          ],
                                          if (filtered)
                                            Align(
                                                alignment: Alignment.centerLeft,
                                                child: TextButton.icon(
                                                    onPressed: clearFilters,
                                                    icon: const Icon(
                                                        Icons
                                                            .filter_alt_off_outlined,
                                                        size: 18),
                                                    label: const Text(
                                                        'Clear filters'))),
                                          if (loading)
                                            const Padding(
                                                padding: EdgeInsets.symmetric(
                                                    vertical: 14),
                                                child: LinearProgressIndicator(
                                                    semanticsLabel:
                                                        'Checking grower availability',
                                                    minHeight: 3)),
                                          if (failed)
                                            Card(
                                                child: ListTile(
                                                    title: Text(retryAppend
                                                        ? 'Cannot load more growers'
                                                        : 'Cannot refresh growers'),
                                                    subtitle: Text(stores
                                                            .isEmpty
                                                        ? 'Check your connection and try again.'
                                                        : 'Showing previously loaded listings.'),
                                                    trailing: IconButton(
                                                        tooltip:
                                                            'Refresh growers',
                                                        onPressed: () => load(
                                                            append:
                                                                retryAppend),
                                                        icon: const Icon(
                                                            Icons.refresh)))),
                                          if (!failed &&
                                              !loading &&
                                              rows.isEmpty) ...[
                                            const SizedBox(height: 12),
                                            FieldNotice(
                                                title: canLoadMore
                                                    ? 'More growers to check'
                                                    : empty,
                                                message: canLoadMore
                                                    ? 'Load the next listings to continue looking.'
                                                    : tab == 2
                                                        ? saved.isEmpty
                                                            ? 'Tap the heart on a grower to keep them here.'
                                                            : 'These stores are no longer public. Your saved choices are still on this phone.'
                                                        : filtered
                                                            ? 'Try another city or clear filters to see all growers.'
                                                            : 'Approved growers will appear here when they publish a store.'),
                                            if (tab == 2 && !canLoadMore)
                                              TextButton(
                                                  onPressed: () => pick(0),
                                                  child: const Text(
                                                      'Browse growers'))
                                          ],
                                        ]
                                      ]))),
                          if (!account)
                            SliverPadding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 16),
                                sliver: SliverList.builder(
                                    itemCount: rows.length,
                                    itemBuilder: (context, i) =>
                                        listing(rows[i], tab == 0))),
                          if (!account)
                            SliverToBoxAdapter(
                                child: Padding(
                                    padding: const EdgeInsets.fromLTRB(
                                        16, 8, 16, 24),
                                    child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.stretch,
                                        children: [
                                          if (canLoadMore && !failed)
                                            OutlinedButton(
                                                onPressed: loading
                                                    ? null
                                                    : () => load(append: true),
                                                child: const Text(
                                                    'Load more growers')),
                                          if (rows.isNotEmpty)
                                            const Padding(
                                                padding: EdgeInsets.symmetric(
                                                    vertical: 10),
                                                child: Text(
                                                    'Confirm the price and pickup time directly with the grower.',
                                                    style: TextStyle(
                                                        color:
                                                            FieldColors.muted,
                                                        fontSize: 12)))
                                        ])))
                        ]))),
            bottomNavigationBar:
                FieldNav(index: tab, onPick: pick, items: const [
              ('Home', Icons.home_outlined),
              ('Search', Icons.search),
              ('Saved', Icons.favorite_outline),
              ('Account', Icons.person_outline)
            ])));
  }
}
