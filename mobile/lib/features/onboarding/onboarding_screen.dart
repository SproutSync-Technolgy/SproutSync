import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/theme/sprout_tokens.dart';
import '../auth/entry_screen.dart';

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
    'Every grower is checked and approved before they appear.',
  ),
  (
    'harvest',
    'Compare',
    'See price, stock and a fair rating',
    'Quality ratings come from independent evaluators — not the grower.',
  ),
  (
    'packed',
    'Connect',
    'Message the grower, pay at pickup',
    'No cart and no online payment. You deal with the grower directly.',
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
      final prefs = await SharedPreferences.getInstance().timeout(
        const Duration(seconds: 3),
      );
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
  final pages = PageController();
  @override
  void dispose() {
    pages.dispose();
    super.dispose();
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
            semanticsLabel: 'Opening SproutSync',
          ),
        ),
      );
    }
    if (!showTour!) return widget.builder(firstVisit);
    final motion = Duration(
      milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 220,
    );
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Column(
              children: [
                Expanded(
                  child: PageView.builder(
                    controller: pages,
                    itemCount: _slides.length,
                    onPageChanged: (i) => setState(() => step = i),
                    itemBuilder: (context, i) {
                      final slide = _slides[i];
                      return ListView(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(32),
                            child: Stack(
                              children: [
                                Image.asset(
                                  'assets/${_photos[slide.$1]}',
                                  width: double.infinity,
                                  height:
                                      (MediaQuery.sizeOf(context).height * .48)
                                          .clamp(185.0, 450.0),
                                  fit: BoxFit.cover,
                                  cacheWidth: _photoWidth(context),
                                ),
                                Positioned(
                                  top: 10,
                                  right: 12,
                                  child: TextButton(
                                    style: TextButton.styleFrom(
                                      backgroundColor: Colors.white,
                                      foregroundColor: FieldColors.ink,
                                    ),
                                    onPressed: finish,
                                    child: const Text('Skip'),
                                  ),
                                ),
                                Positioned(
                                  bottom: 16,
                                  left: 16,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      color: FieldColors.lime,
                                      borderRadius: BorderRadius.circular(40),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 16,
                                        vertical: 7,
                                      ),
                                      child: Text(
                                        '${i + 1} · ${slide.$2}',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 13,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(12, 22, 12, 10),
                            child: Text(slide.$3, style: entryTitle),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            child: Text(
                              slide.$4,
                              style: const TextStyle(
                                height: 1.48,
                                color: FieldColors.muted,
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ),
                Semantics(
                  label: 'Introduction ${step + 1} of 3',
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      for (int i = 0; i < 3; i++)
                        AnimatedContainer(
                          duration: motion,
                          margin: const EdgeInsets.all(3),
                          width: i == step ? 24 : 7,
                          height: 7,
                          decoration: BoxDecoration(
                            color: i == step
                                ? FieldColors.ink
                                : FieldColors.pale,
                            borderRadius: BorderRadius.circular(24),
                          ),
                        ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 20, 18),
                  child: SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      iconAlignment: IconAlignment.end,
                      icon: const Icon(Icons.arrow_forward),
                      label: Text(step == 2 ? 'Get started' : 'Next'),
                      onPressed: () {
                        if (step == 2) {
                          finish();
                        } else if (motion == Duration.zero) {
                          pages.jumpToPage(step + 1);
                        } else {
                          pages.nextPage(
                            duration: motion,
                            curve: Curves.easeOutCubic,
                          );
                        }
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
