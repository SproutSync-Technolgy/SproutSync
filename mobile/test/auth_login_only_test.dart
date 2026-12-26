import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sproutsync_mobile/core/network/mobile_api_client.dart';
import 'package:sproutsync_mobile/core/theme/sprout_theme.dart';
import 'package:sproutsync_mobile/features/onboarding/onboarding_screen.dart';
import 'package:sproutsync_mobile/features/auth/login_screen.dart';
import 'package:sproutsync_mobile/app/session_gate.dart';
import 'package:sproutsync_mobile/app/idle_session_watcher.dart';
import 'package:sproutsync_mobile/core/validation/validators.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  Widget entry() => MaterialApp(
    theme: fieldTheme(),
    home: WelcomeFlow(
      builder: (first) => MobileAuth(initialStep: first ? 'welcome' : 'login'),
    ),
  );

  testWidgets(
    'returning users can replay the new tour without resetting sign-in',
    (tester) async {
      SharedPreferences.setMockInitialValues({
        'welcomeSeen': true,
        'savedStores': ['one'],
      });
      await tester.pumpWidget(entry());
      await tester.pumpAndSettle();
      await tester.tap(find.text('View tour'));
      await tester.pumpAndSettle();
      expect(find.text('1 · Find'), findsOneWidget);
      await tester.tap(find.text('Skip'));
      await tester.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Browse growers as a guest'), findsOneWidget);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('savedStores'), ['one']);
      expect(prefs.getBool('welcomeSeen'), isTrue);
    },
  );

  testWidgets('tour swipes forward and back without skipping the role choice', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.flingFrom(
      tester.getCenter(find.byType(Image).first),
      const Offset(-260, 0),
      850,
    );
    await tester.pumpAndSettle();
    expect(find.text('2 · Compare'), findsOneWidget);
    await tester.flingFrom(
      tester.getCenter(find.byType(Image).first),
      const Offset(260, 0),
      850,
    );
    await tester.pumpAndSettle();
    expect(find.text('1 · Find'), findsOneWidget);
  });

  testWidgets(
    'three slides lead to buyer and staff choices on a narrow phone',
    (tester) async {
      tester.view.physicalSize = const Size(340, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(entry());
      await tester.pumpAndSettle();
      expect(find.text('Fresh sprouts from growers near you'), findsOneWidget);
      for (final title in ['Next', 'Next', 'Get started']) {
        await tester.ensureVisible(find.text(title));
        await tester.pumpAndSettle();
        await tester.tap(find.text(title));
        await tester.pumpAndSettle();
      }
      expect(find.text("I'm buying sprouts"), findsOneWidget);
      await tester.ensureVisible(find.text('I grow or check sprouts'));
      await tester.tap(find.text('I grow or check sprouts'));
      await tester.pumpAndSettle();
      expect(find.text('Which one are you?'), findsOneWidget);
      await tester.tap(find.text('Grower'));
      await tester.pumpAndSettle();
      expect(find.text('Signing in as a grower'), findsOneWidget);
      expect(find.text('Sign in'), findsOneWidget);
      await tester.tap(find.text('Change'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Quality checker'));
      await tester.pumpAndSettle();
      expect(find.text('Signing in as a quality checker'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.text('Which one are you?'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Skip opens welcome once and a later launch opens sign-in', (
    tester,
  ) async {
    await tester.pumpWidget(entry());
    await tester.pumpAndSettle();
    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();
    expect(find.text("I'm buying sprouts"), findsOneWidget);
    await tester.tap(find.text("I'm buying sprouts"));
    await tester.pumpAndSettle();
    expect(find.text('Guest browsing'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(entry());
    expect(find.text('Next'), findsNothing);
    await tester.pumpAndSettle();
    expect(find.text('Skip'), findsNothing);
    expect(find.text('Email address'), findsOneWidget);
    expect(find.text('Browse growers as a guest'), findsOneWidget);
  });

  testWidgets(
    'a launch interrupted during the introduction still counts as a visit',
    (tester) async {
      await tester.pumpWidget(entry());
      await tester.pumpAndSettle();
      expect(find.text('Skip'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(entry());
      await tester.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Next'), findsNothing);
    },
  );
  testWidgets(
    'a returning buyer can browse and return to sign-in without an account',
    (tester) async {
      SharedPreferences.setMockInitialValues({'welcomeSeen': true});
      await tester.pumpWidget(entry());
      await tester.pumpAndSettle();
      expect(find.text('Skip'), findsNothing);
      await tester.tap(find.text('Browse growers as a guest'));
      await tester.pumpAndSettle();
      expect(find.text('Guest browsing'), findsOneWidget);
      expect(find.text('Saved'), findsOneWidget);
      await tester.tap(find.text('Account'));
      await tester.pumpAndSettle();
      expect(find.text('Grower or evaluator sign in'), findsOneWidget);
      await tester.ensureVisible(find.text('Leave guest browsing'));
      await tester.tap(find.text('Leave guest browsing'));
      await tester.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('Next'), findsNothing);
    },
  );
  test('reset requires a strong password', () {
    expect(passwordError('short'), isNotNull);
    expect(passwordError('Newphrase77'), isNull);
  });
  testWidgets('unknown identity clears local tokens and offers guest access', (
    t,
  ) async {
    const err = ApiFailure(
      'ACCOUNT_NOT_FOUND',
      'Use an existing account.',
      403,
    );
    expect(shouldClearSession(err), isTrue);
    expect(
      shouldClearSession(
        const ApiFailure('ACCOUNT_PENDING_APPROVAL', 'Waiting', 403),
      ),
      isFalse,
    );
    var guest = false;
    await t.pumpWidget(
      MaterialApp(
        home: AccessNotice(
          failure: err,
          onExit: () {},
          onGuest: () => guest = true,
        ),
      ),
    );
    expect(find.text('Staff account not found'), findsOneWidget);
    await t.tap(find.text('Browse as a buyer'));
    expect(guest, isTrue);
  });
  testWidgets('idle warning can extend once, then ends at 15 minutes', (
    t,
  ) async {
    var ended = false;
    DateTime time = DateTime.utc(2026);
    await t.pumpWidget(
      MaterialApp(
        home: IdleSessionWatcher(
          onExit: () => ended = true,
          clock: () => time,
          child: const Scaffold(body: Text('Private')),
        ),
      ),
    );
    time = time.add(const Duration(minutes: 14));
    await t.pump(const Duration(minutes: 14));
    expect(find.text('Still there?'), findsOneWidget);
    expect(ended, isFalse);
    await t.tap(find.text('Stay signed in'));
    await t.pump();
    time = time.add(const Duration(minutes: 14));
    await t.pump(const Duration(minutes: 14));
    time = time.add(const Duration(minutes: 1));
    await t.pump(const Duration(minutes: 1));
    expect(ended, isTrue);
  });
  testWidgets('resume after expiry locks the session', (t) async {
    var count = 0;
    var time = DateTime.utc(2026);
    await t.pumpWidget(
      MaterialApp(
        home: IdleSessionWatcher(
          onExit: () => count++,
          clock: () => time,
          child: const SizedBox(),
        ),
      ),
    );
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await t.pump();
    time = time.add(const Duration(minutes: 16));
    t.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await t.pump();
    expect(count, 1);
  });
  for (final scale in [1.5, 2.0]) {
    testWidgets('onboarding and login at scale $scale', (t) async {
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = const Size(320, 740);
      addTearDown(t.view.resetDevicePixelRatio);
      addTearDown(t.view.resetPhysicalSize);
      await t.pumpWidget(
        MaterialApp(
          theme: fieldTheme(),
          home: MediaQuery(
            data: MediaQueryData(
              size: const Size(320, 740),
              textScaler: TextScaler.linear(scale),
              disableAnimations: true,
            ),
            child: WelcomeFlow(builder: (_) => const MobileAuth()),
          ),
        ),
      );
      await t.pumpAndSettle();
      await t.tap(find.text('Skip'));
      await t.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.byIcon(Icons.person_add_alt_1_outlined), findsNothing);
    });
  }
}
