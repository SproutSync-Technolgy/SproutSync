import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'screens.dart';
import 'market.dart';
import 'entry_views.dart';
import 'startup.dart';
import 'workflow_api.dart';
import 'onboarding.dart';
import 'registration.dart';
import 'auth_redirect.dart';
import 'field_widgets.dart';

/// Public project URL supplied when building the application.
const supabaseUrl = String.fromEnvironment('SUPABASE_URL');

/// Public client key; database policies enforce account access.
const supabaseKey = String.fromEnvironment('SUPABASE_ANON_KEY');

/// Mount the native UI before reading any platform storage or session.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(SproutSyncMobileApp(
      configured: supabaseUrl.isNotEmpty && supabaseKey.isNotEmpty));
}

Future<void> _connect(bool temporary) async {
  final LocalStorage store =
      temporary ? const EmptyLocalStorage() : SecureSessionStore(supabaseUrl);
  // Check the key store before constructing Supabase's process-wide client.
  // If Android cannot unlock it, the user can explicitly choose a transient
  // session. No saved token is erased or copied to unencrypted storage.
  if (!temporary) {
    try {
      await store.initialize().timeout(const Duration(seconds: 8));
    } catch (_) {
      throw const SessionStorageUnavailable();
    }
  }
  try {
    await Supabase.initialize(
      url: supabaseUrl,
      publishableKey: supabaseKey,
      authOptions: FlutterAuthClientOptions(localStorage: store),
    );
  } catch (_) {
    // Initialization can fail after the SDK has assigned its singleton.
    // Retrying must not reuse a partially initialized client.
    await Supabase.instance.dispose();
    rethrow;
  }
}

/// Configures the shared mobile theme and authenticated entry.
class SproutSyncMobileApp extends StatelessWidget {
  /// Creates the SproutSyncMobileApp widget or field definition.
  const SproutSyncMobileApp({super.key, this.configured = false});

  /// Whether this build has the public Supabase configuration.
  final bool configured;
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SproutSync',
      debugShowCheckedModeBanner: false,
      theme: fieldTheme(),
      home: configured
          ? const StartupGate(initialize: _connect, child: SessionGate())
          : const Scaffold(
              body: SafeArea(
                  child: Center(
                      child: Padding(
                          padding: EdgeInsets.all(28),
                          child:
                              Column(mainAxisSize: MainAxisSize.min, children: [
                            Icon(Icons.eco, size: 64, color: Color(0xFF1F6F45)),
                            SizedBox(height: 20),
                            Text('Welcome to SproutSync',
                                style: TextStyle(
                                    fontSize: 25, fontWeight: FontWeight.bold)),
                            SizedBox(height: 12),
                            Text(
                                'Configure SUPABASE_URL and SUPABASE_ANON_KEY to connect this mobile build.',
                                textAlign: TextAlign.center)
                          ]))))),
    );
  }
}

/// Routes sessions through email verification, profile review and the workspace.
class SessionGate extends StatefulWidget {
  /// Creates the SessionGate widget or field definition.
  const SessionGate({super.key});
  @override
  State<SessionGate> createState() => _SessionGateState();
}

class _SessionGateState extends State<SessionGate> {
  final client = Supabase.instance.client;
  StreamSubscription<AuthState>? subscription;
  String? userId;
  Map<String, dynamic>? profile;
  String? error;
  bool recovery = false, returning = false, needsFactor = false;
  int version = 0;
  @override
  void initState() {
    super.initState();
    userId = client.auth.currentUser?.id;
    if (userId != null) unawaited(loadProfile());
    subscription = client.auth.onAuthStateChange.listen((state) {
      if (!mounted) return;
      if (state.event == AuthChangeEvent.passwordRecovery) {
        setState(() => recovery = true);
      }
      final next = state.session?.user.id;
      if (next != userId) {
        setState(() {
          userId = next;
          needsFactor = false;
          if (next == null) {
            returning = true;
            recovery = false;
          }
          version++;
          profile = null;
          error = null;
        });
        if (next != null) unawaited(loadProfile());
      } else if (next != null && state.event == AuthChangeEvent.signedIn) {
        unawaited(loadProfile());
      }
    }, onError: (Object failure) {
      if (!mounted || userId == null) return;
      setState(() {
        version++;
        profile = null;
        error =
            'Could not refresh your session. Check your connection and try again.';
      });
    });
  }

  Future<void> loadProfile() async {
    final expected = userId;
    final ticket = ++version;
    try {
      final level = client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (level.nextLevel == AuthenticatorAssuranceLevels.aal2 &&
          level.currentLevel != AuthenticatorAssuranceLevels.aal2) {
        if (mounted) {
          setState(() {
            needsFactor = true;
            profile = null;
          });
        }
        return;
      }
      if (mounted) {
        setState(() {
          needsFactor = false;
          error = null;
        });
      }
      final result = Map<String, dynamic>.from(await client
          .rpc('ensure_profile')
          .timeout(const Duration(seconds: 15)));
      if (mounted && version == ticket && userId == expected) {
        setState(() => profile = result);
      }
    } catch (e) {
      if (mounted && version == ticket && userId == expected) {
        setState(() => error = readableError(e));
      }
    }
  }

  @override
  void dispose() {
    subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (recovery) {
      return MobileAuth(
          initialStep: 'password',
          onRecovered: () => setState(() => recovery = false));
    }
    if (userId == null) {
      return WelcomeFlow(
          skipIntro: returning,
          builder: (first) =>
              MobileAuth(initialStep: first ? "welcome" : "login"));
    }
    if (needsFactor) return _SecondFactor(onDone: loadProfile);
    if (error != null) {
      return Scaffold(
          body: SafeArea(
              child: Center(
                  child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Text(error!, textAlign: TextAlign.center),
                        FilledButton(
                            onPressed: loadProfile,
                            child: const Text('Try again')),
                        TextButton(
                            onPressed: () =>
                                client.auth.signOut(scope: SignOutScope.local),
                            child: const Text('Sign out'))
                      ])))));
    }
    if (profile == null) {
      return const Scaffold(body: SafeArea(child: FieldLoading()));
    }
    if (['admin', 'superadmin'].contains(profile!['role'])) {
      return Scaffold(
          body: SafeArea(
              child: Center(
                  child: SingleChildScrollView(
                      padding: const EdgeInsets.all(24),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        const Icon(Icons.admin_panel_settings_outlined,
                            size: 48, color: FieldColors.forest),
                        const SizedBox(height: 16),
                        const Text('Use the admin console', style: entryTitle),
                        const SizedBox(height: 12),
                        const Text(
                            'Administrator accounts use the web console. Sign out to use a grower or quality checker account here.'),
                        const SizedBox(height: 20),
                        FilledButton(
                            onPressed: () =>
                                client.auth.signOut(scope: SignOutScope.local),
                            child: const Text('Sign out'))
                      ])))));
    }
    if (profile!['profile_complete'] != true &&
        profile!['registration_provider'] == 'google' &&
        profile!['onboarding_email_verified_at'] == null) {
      return GoogleEmailVerification(
          profile: profile!, onVerified: loadProfile);
    }
    if (profile!['profile_complete'] != true) {
      return ProfileForm(
          profile: profile!, onSaved: (next) => setState(() => profile = next));
    }
    if (profile!['role'] == 'pending' && profile!['is_active'] == true) {
      return _Application(onRefresh: loadProfile);
    }
    if (!['operator', 'evaluator'].contains(profile!['role']) ||
        profile!['is_active'] != true) {
      return Scaffold(
          body: SafeArea(
              child: Center(
                  child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        const Icon(Icons.lock_outline,
                            size: 48, color: FieldColors.forest),
                        const SizedBox(height: 16),
                        const Text('Workspace access pending',
                            style: TextStyle(
                                fontSize: 24, fontWeight: FontWeight.w700)),
                        const SizedBox(height: 12),
                        const Text(
                            'Ask your administrator to confirm that your account is active and your role is approved.',
                            textAlign: TextAlign.center),
                        const SizedBox(height: 20),
                        FilledButton(
                            onPressed: loadProfile,
                            child: const Text('Check access again')),
                        TextButton(
                            onPressed: () =>
                                client.auth.signOut(scope: SignOutScope.local),
                            child: const Text('Sign out')),
                      ])))));
    }
    return MobileWorkspace(
        key: ValueKey('${profile!['id']}:${profile!['role']}'),
        profile: profile!,
        onProfile: (next) => setState(() => profile = next));
  }
}

/// Returns an actionable service error without exposing private diagnostics.
String readableError(Object error) => error is WorkflowFailure
    ? error.message
    : error is AuthException
        ? error.message
        : error is PostgrestException
            ? error.message
            : 'Could not connect. Please try again.';

/// Presents email, password, Google and recovery authentication screens.
class MobileAuth extends StatefulWidget {
  /// Creates the MobileAuth widget or field definition.
  const MobileAuth({super.key, this.initialStep = 'login', this.onRecovered});

  /// The first authentication step to show.
  final String initialStep;

  /// Returns to the workspace after changing the password.
  final VoidCallback? onRecovered;
  @override
  State<MobileAuth> createState() => _MobileAuthState();
}

class _MobileAuthState extends State<MobileAuth> {
  final form = GlobalKey<FormState>();
  final email = TextEditingController(),
      password = TextEditingController(),
      confirmation = TextEditingController(),
      code = TextEditingController();
  late String step;
  bool busy = false, showPassword = false, browsing = false;
  String? entryRole;
  String? error;
  int cooldown = 0;
  Timer? timer;
  SupabaseClient get client => Supabase.instance.client;
  @override
  void initState() {
    super.initState();
    step = widget.initialStep;
  }

  @override
  void dispose() {
    timer?.cancel();
    email.dispose();
    password.dispose();
    confirmation.dispose();
    code.dispose();
    super.dispose();
  }

  void startCooldown() {
    timer?.cancel();
    setState(() => cooldown = 60);
    timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      setState(() => cooldown--);
      if (cooldown <= 0) t.cancel();
    });
  }

  Future<void> submit() async {
    if (busy || !form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final address = email.text.trim().toLowerCase();
      if (step == 'login') {
        await client.auth
            .signInWithPassword(email: address, password: password.text);
      } else if (step == 'recovery') {
        await client.auth.verifyOTP(
            email: address, token: code.text.trim(), type: OtpType.recovery);
        if (mounted) {
          timer?.cancel();
          code.clear();
          setState(() => step = 'password');
        }
      } else if (step == 'reset') {
        await client.auth
            .resetPasswordForEmail(address, redirectTo: authCallbackUrl());
        if (mounted) {
          setState(() => step = 'recovery');
          startCooldown();
        }
      } else if (step == 'password') {
        await client.auth.updateUser(UserAttributes(password: password.text));
        widget.onRecovered?.call();
      }
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> resend() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await client.auth.resetPasswordForEmail(email.text.trim(),
          redirectTo: authCallbackUrl());
      if (mounted) startCooldown();
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> signInWithGoogle() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final opened = await client.auth.signInWithOAuth(OAuthProvider.google,
          redirectTo: authCallbackUrl(),
          authScreenLaunchMode: authBrowserLaunchMode());
      if (!opened && mounted) {
        setState(() => error =
            'Could not open Google sign-in. Install or enable a web browser and try again.');
      }
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void enter(String next) {
    if (busy) return;
    FocusScope.of(context).unfocus();
    timer?.cancel();
    cooldown = 0;
    final address = email.text;
    form.currentState?.reset();
    email.text = address;
    password.clear();
    confirmation.clear();
    code.clear();
    setState(() {
      error = null;
      showPassword = false;
      browsing = next == 'buyer';
      if (browsing) return;
      if (next == 'operator' || next == 'evaluator') {
        entryRole = next;
        step = 'login';
      } else {
        if (next == 'roles' || next == 'welcome') {
          entryRole = null;
        }
        step = next;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (step == 'register') {
      return StaffRegistration(
          initialRole: entryRole,
          initialEmail: email.text.trim(),
          onExit: (address, role) {
            entryRole = role;
            enter('login');
            email.text = address;
          });
    }
    if (browsing) {
      return BuyerDirectory(
          onExit: () => setState(() => browsing = false),
          onSignIn: () => enter('roles'));
    }
    final choices = step == 'welcome' || step == 'roles';
    final canGoBack = !busy &&
        step != 'password' &&
        step != 'welcome' &&
        !(step == 'login' && entryRole == null);
    void back() => enter(step == 'roles'
        ? 'welcome'
        : step == 'login'
            ? 'roles'
            : 'login');
    return PopScope(
        canPop: !canGoBack && !busy,
        onPopInvokedWithResult: (popped, _) {
          if (!popped && canGoBack) back();
        },
        child: TweenAnimationBuilder<double>(
            key: ValueKey(step),
            tween: Tween(begin: 0, end: 1),
            duration: Duration(
                milliseconds:
                    MediaQuery.disableAnimationsOf(context) ? 0 : 180),
            curve: Curves.easeOut,
            builder: (context, t, child) => Transform.translate(
                offset: Offset(12 * (1 - t), 0), child: child),
            child: choices
                ? EntryChoices(
                    roles: step == 'roles',
                    onBack: back,
                    onSelect: (next) => enter(next == 'staff' ? 'roles' : next))
                : credentials(context, canGoBack ? back : null)));
  }

  Widget credentials(BuildContext context, VoidCallback? back) {
    final verify = step == 'recovery';
    final title = {
      'login': 'Welcome back',
      'reset': 'Reset password',
      'recovery': 'Verify reset code',
      'password': 'New password'
    }[step]!;
    return Scaffold(
        body: SafeArea(
            child: Align(
                alignment: Alignment.topCenter,
                child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 460),
                    child: SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
                        child: Form(
                            key: form,
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (back != null)
                                    Align(
                                        alignment: Alignment.centerLeft,
                                        child: IconButton.filledTonal(
                                            style: IconButton.styleFrom(
                                                backgroundColor: Colors.white),
                                            onPressed: back,
                                            tooltip: 'Back',
                                            icon: const Icon(Icons.arrow_back,
                                                size: 20)))
                                  else
                                    Row(children: [
                                      Image.asset('assets/logo.png',
                                          width: 36,
                                          height: 36,
                                          cacheWidth: 108),
                                      const SizedBox(width: 8),
                                      const Expanded(
                                          child: Text('SproutSync',
                                              style: TextStyle(
                                                  fontSize: 18,
                                                  fontWeight:
                                                      FontWeight.w800))),
                                      if (step == 'login')
                                        TextButton(
                                            onPressed: busy
                                                ? null
                                                : () =>
                                                    WelcomeFlow.replay(context),
                                            child: const Text('View tour')),
                                    ]),
                                  const SizedBox(height: 18),
                                  if (entryRole != null && step == 'login')
                                    const Padding(
                                        padding: EdgeInsets.only(bottom: 6),
                                        child: Text('STEP 2 OF 2 · SIGN IN',
                                            style: entryLabel)),
                                  Text(title, style: entryTitle),
                                  if (step == 'login' && entryRole == null)
                                    const Padding(
                                        padding: EdgeInsets.only(top: 5),
                                        child: Text(
                                            'Sign in to manage trays or review quality checks.',
                                            style: TextStyle(
                                                color: FieldColors.muted,
                                                fontSize: 14))),
                                  const SizedBox(height: 14),
                                  if (entryRole != null && step == 'login')
                                    Container(
                                        decoration: BoxDecoration(
                                            color: Colors.white,
                                            borderRadius:
                                                BorderRadius.circular(16),
                                            border: Border.all(
                                                color:
                                                    const Color(0xffdce5df))),
                                        padding: const EdgeInsets.only(
                                            left: 10, top: 4, bottom: 4),
                                        child: Row(children: [
                                          CircleAvatar(
                                              radius: 18,
                                              backgroundColor: FieldColors.ink,
                                              child: Icon(
                                                  entryRole == 'operator'
                                                      ? Icons.spa_outlined
                                                      : Icons
                                                          .assignment_turned_in_outlined,
                                                  color: FieldColors.lime,
                                                  size: 17)),
                                          const SizedBox(width: 10),
                                          Expanded(
                                              child: Text(
                                                  entryRole == 'operator'
                                                      ? 'Signing in as a grower'
                                                      : 'Signing in as a quality checker',
                                                  style: const TextStyle(
                                                      fontSize: 13))),
                                          TextButton(
                                              onPressed: busy
                                                  ? null
                                                  : () => enter('roles'),
                                              child: const Text('Change'))
                                        ]))
                                  else if (step == 'login')
                                    Material(
                                        color: FieldColors.mint,
                                        borderRadius: BorderRadius.circular(18),
                                        child: InkWell(
                                            borderRadius:
                                                BorderRadius.circular(18),
                                            onTap: busy
                                                ? null
                                                : () => enter('buyer'),
                                            child: const Padding(
                                                padding: EdgeInsets.symmetric(
                                                    horizontal: 14,
                                                    vertical: 14),
                                                child: Row(children: [
                                                  Icon(
                                                      Icons
                                                          .shopping_basket_outlined,
                                                      color: FieldColors.forest,
                                                      size: 21),
                                                  SizedBox(width: 10),
                                                  Expanded(
                                                      child: Text(
                                                          'Browse growers as a guest',
                                                          style: TextStyle(
                                                              color: FieldColors
                                                                  .ink,
                                                              fontWeight:
                                                                  FontWeight
                                                                      .w700))),
                                                  Icon(Icons.arrow_forward,
                                                      color: FieldColors.forest,
                                                      size: 19)
                                                ]))))
                                  else
                                    Text(
                                        verify
                                            ? 'Open the link sent to ${email.text}. If the email contains a code, enter it here.'
                                            : switch (step) {
                                                'reset' =>
                                                  'Enter your email to reset your password.',
                                                _ =>
                                                  'Choose a new password for your account.'
                                              },
                                        style: const TextStyle(
                                            color: FieldColors.muted)),
                                  const SizedBox(height: 24),
                                  if (!verify && step != 'password')
                                    TextFormField(
                                        controller: email,
                                        textInputAction: step == 'login'
                                            ? TextInputAction.next
                                            : TextInputAction.done,
                                        onFieldSubmitted: step == 'login'
                                            ? null
                                            : (_) => submit(),
                                        autocorrect: false,
                                        enableSuggestions: false,
                                        enabled: !busy,
                                        keyboardType:
                                            TextInputType.emailAddress,
                                        autofillHints: const [
                                          AutofillHints.email
                                        ],
                                        decoration: const InputDecoration(
                                            prefixIcon: Icon(
                                                Icons.mail_outline_rounded,
                                                size: 20),
                                            hintText: 'name@example.com',
                                            labelText: 'Email address'),
                                        validator: (v) => v != null &&
                                                RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
                                                    .hasMatch(v.trim())
                                            ? null
                                            : 'Enter a valid email'),
                                  if (verify)
                                    TextFormField(
                                        controller: code,
                                        textInputAction: TextInputAction.done,
                                        onFieldSubmitted: (_) => submit(),
                                        enabled: !busy,
                                        keyboardType: TextInputType.number,
                                        autofillHints: const [
                                          AutofillHints.oneTimeCode
                                        ],
                                        maxLength: 8,
                                        decoration: const InputDecoration(
                                            labelText: 'Verification code'),
                                        validator: (v) => RegExp(r'^\d{6,8}$')
                                                .hasMatch(v ?? '')
                                            ? null
                                            : 'Enter the code from your email'),
                                  if (['login', 'password'].contains(step)) ...[
                                    const SizedBox(height: 16),
                                    TextFormField(
                                        controller: password,
                                        textInputAction: step == 'login'
                                            ? TextInputAction.done
                                            : TextInputAction.next,
                                        onFieldSubmitted: step == 'login'
                                            ? (_) => submit()
                                            : null,
                                        enableSuggestions: false,
                                        autocorrect: false,
                                        enabled: !busy,
                                        obscureText: !showPassword,
                                        decoration: InputDecoration(
                                            prefixIcon: const Icon(
                                                Icons.lock_outline_rounded,
                                                size: 20),
                                            labelText: 'Password',
                                            suffixIcon: IconButton(
                                                tooltip: showPassword
                                                    ? 'Hide password'
                                                    : 'Show password',
                                                onPressed: () => setState(() =>
                                                    showPassword =
                                                        !showPassword),
                                                icon: Icon(showPassword
                                                    ? Icons.visibility_off
                                                    : Icons.visibility))),
                                        autofillHints: [
                                          step == 'login'
                                              ? AutofillHints.password
                                              : AutofillHints.newPassword
                                        ],
                                        validator: (v) => step == 'login'
                                            ? ((v ?? '').isEmpty
                                                ? 'Enter your password.'
                                                : null)
                                            : passwordError(v ?? '')),
                                    if (step != 'login') ...[
                                      const SizedBox(height: 16),
                                      TextFormField(
                                          controller: confirmation,
                                          textInputAction: TextInputAction.done,
                                          onFieldSubmitted: (_) => submit(),
                                          enabled: !busy,
                                          obscureText: !showPassword,
                                          decoration: const InputDecoration(
                                              labelText: 'Confirm password'),
                                          validator: (v) => v == password.text
                                              ? null
                                              : 'Passwords do not match')
                                    ],
                                  ],
                                  if (step == 'login')
                                    Align(
                                        alignment: Alignment.centerLeft,
                                        child: TextButton(
                                            onPressed: busy
                                                ? null
                                                : () => enter('reset'),
                                            child: const Text(
                                                'Forgot password?'))),
                                  if (error != null)
                                    Padding(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 12),
                                        child: Text(error!,
                                            style: TextStyle(
                                                color: Theme.of(context)
                                                    .colorScheme
                                                    .error))),
                                  const SizedBox(height: 8),
                                  FilledButton(
                                      onPressed: busy ? null : submit,
                                      child: Padding(
                                          padding: const EdgeInsets.all(12),
                                          child: busy
                                              ? const SizedBox.square(
                                                  dimension: 21,
                                                  child:
                                                      CircularProgressIndicator(
                                                          strokeWidth: 2,
                                                          semanticsLabel:
                                                              'Please wait…'))
                                              : Text(verify
                                                  ? 'Verify code'
                                                  : step == 'password'
                                                      ? 'Save password'
                                                      : step == 'login'
                                                          ? 'Sign in'
                                                          : step == 'reset'
                                                              ? 'Send reset email'
                                                              : title))),
                                  if (verify)
                                    TextButton(
                                        onPressed: busy || cooldown > 0
                                            ? null
                                            : resend,
                                        child: Text(cooldown > 0
                                            ? 'Resend in ${cooldown}s'
                                            : 'Resend code')),
                                  if (step == 'login') ...[
                                    const Padding(
                                        padding:
                                            EdgeInsets.symmetric(vertical: 16),
                                        child: Row(children: [
                                          Expanded(child: Divider()),
                                          Padding(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 12),
                                              child: Text('or continue with',
                                                  style: TextStyle(
                                                      fontSize: 12,
                                                      color:
                                                          FieldColors.muted))),
                                          Expanded(child: Divider())
                                        ])),
                                    OutlinedButton(
                                        onPressed:
                                            busy ? null : signInWithGoogle,
                                        child: const Padding(
                                            padding: EdgeInsets.all(12),
                                            child: Text('Google'))),
                                    const SizedBox(height: 6),
                                    TextButton(
                                        onPressed: busy
                                            ? null
                                            : () => enter('register'),
                                        child: const Text('Create an account'))
                                  ],
                                  if (!['login', 'password'].contains(step))
                                    TextButton(
                                        onPressed: busy
                                            ? null
                                            : () => setState(() {
                                                  step = 'login';
                                                  error = null;
                                                }),
                                        child: const Text('Back to sign in')),
                                ])))))));
  }
}

/// Collects or confirms the account details persisted in Supabase.
class ProfileForm extends StatefulWidget {
  /// Creates the ProfileForm widget or field definition.
  const ProfileForm(
      {super.key,
      required this.profile,
      required this.onSaved,
      this.editing = false});

  /// The current database profile.
  final Map<String, dynamic> profile;

  /// Receives the successfully saved database profile.
  final ValueChanged<Map<String, dynamic>> onSaved;

  /// Whether an existing profile is being edited.
  final bool editing;
  @override
  State<ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends State<ProfileForm> {
  late bool editDetails = widget.editing ||
      widget.profile['registration_provider'] != 'google' ||
      (widget.profile['first_name'] as String? ?? '').isEmpty;
  final form = GlobalKey<FormState>();
  late final first = TextEditingController(text: widget.profile['first_name']);
  late final last = TextEditingController(text: widget.profile['last_name']);
  late final organization =
      TextEditingController(text: widget.profile['organization']);
  late final phone = TextEditingController(text: widget.profile['phone']);
  bool busy = false;
  String? error;
  @override
  void dispose() {
    first.dispose();
    last.dispose();
    organization.dispose();
    phone.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = Map<String, dynamic>.from(
          await Supabase.instance.client.rpc('save_profile', params: {
        'given_name': first.text.trim(),
        'family_name': last.text.trim(),
        'company': organization.text.trim(),
        'contact_phone': phone.text.trim()
      }));
      if (mounted) widget.onSaved(result);
    } catch (e) {
      if (mounted) setState(() => error = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Personal details')),
      body: SafeArea(
          child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Form(
                  key: form,
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (!widget.editing)
                          const Text('Email verified. One last step.',
                              style: TextStyle(
                                  fontSize: 22, fontWeight: FontWeight.bold)),
                        if (!widget.editing)
                          Text(widget.profile['email'] ?? ''),
                        const SizedBox(height: 24),
                        if (widget.editing)
                          Card(
                              elevation: 0,
                              color: const Color(0xFFF2F7F3),
                              child: Padding(
                                  padding: const EdgeInsets.all(16),
                                  child: Column(children: [
                                    ListTile(
                                        contentPadding: EdgeInsets.zero,
                                        title: const Text('Name'),
                                        subtitle: Text(
                                            '${first.text} ${last.text}'
                                                .trim())),
                                    const Align(
                                        alignment: Alignment.centerLeft,
                                        child: Text(
                                            'Name corrections require a request to Admin IT support.',
                                            style: TextStyle(
                                                fontSize: 12,
                                                color: Colors.black54))),
                                    const SizedBox(height: 10),
                                    ListTile(
                                        contentPadding: EdgeInsets.zero,
                                        title: const Text('Email'),
                                        subtitle: Text(
                                            widget.profile['email'] ?? '')),
                                    const Align(
                                        alignment: Alignment.centerLeft,
                                        child: Text(
                                            'Changing email requires verification. This option is unavailable until verification is added.',
                                            style: TextStyle(
                                                fontSize: 12,
                                                color: Colors.black54))),
                                    const SizedBox(height: 10),
                                    Align(
                                        alignment: Alignment.centerLeft,
                                        child: OutlinedButton.icon(
                                            onPressed: null,
                                            icon: const Icon(
                                                Icons.verified_user_outlined),
                                            label: const Text('Change email')))
                                  ]))),
                        if (!editDetails) ...[
                          for (final entry in [
                            (first, 'First name'),
                            (last, 'Last name'),
                            (organization, 'Organization'),
                            (phone, 'Phone')
                          ])
                            ListTile(
                                title: Text(entry.$2),
                                subtitle: Text(entry.$1.text.isEmpty
                                    ? 'Not provided'
                                    : entry.$1.text)),
                          TextButton.icon(
                              onPressed: () =>
                                  setState(() => editDetails = true),
                              icon: const Icon(Icons.edit_outlined),
                              label: const Text('Edit information')),
                        ],
                        if (editDetails)
                          for (final entry in widget.editing
                              ? [
                                  (
                                    organization,
                                    'Organization (optional)',
                                    160,
                                    false
                                  ),
                                  (phone, 'Phone (optional)', 40, false)
                                ]
                              : [
                                  (first, 'First name', 80, true),
                                  (
                                    last,
                                    'Last name',
                                    80,
                                    widget.profile['registration_provider'] !=
                                        'google'
                                  ),
                                  (
                                    organization,
                                    'Organization (optional)',
                                    160,
                                    false
                                  ),
                                  (phone, 'Phone (optional)', 40, false)
                                ])
                            Padding(
                                padding: const EdgeInsets.only(bottom: 16),
                                child: TextFormField(
                                    controller: entry.$1,
                                    enabled: !busy,
                                    maxLength: entry.$3,
                                    decoration:
                                        InputDecoration(labelText: entry.$2),
                                    validator: (v) =>
                                        entry.$4 && (v?.trim().isEmpty ?? true)
                                            ? 'Required'
                                            : null)),
                        if (error != null)
                          Text(error!,
                              style: const TextStyle(color: Colors.red)),
                        FilledButton(
                            onPressed: busy ? null : save,
                            child: Text(busy
                                ? 'Saving…'
                                : widget.editing
                                    ? 'Save contact details'
                                    : widget.profile['registration_provider'] ==
                                            'google'
                                        ? 'Confirm & continue'
                                        : 'Open dashboard')),
                      ])))));
}

class _SecondFactor extends StatefulWidget {
  const _SecondFactor({required this.onDone});
  final Future<void> Function() onDone;
  @override
  State<_SecondFactor> createState() => _SecondFactorState();
}

class _SecondFactorState extends State<_SecondFactor> {
  final auth = Supabase.instance.client.auth;
  String code = '', problem = '';
  bool busy = false;
  Future<void> verify() async {
    setState(() {
      busy = true;
      problem = '';
    });
    try {
      final factors = await auth.mfa.listFactors();
      if (factors.totp.isEmpty) {
        throw const WorkflowFailure(
            'No authenticator available. Contact your administrator.');
      }
      await auth.mfa
          .challengeAndVerify(factorId: factors.totp.first.id, code: code);
      if (mounted) await widget.onDone();
    } catch (e) {
      if (mounted) setState(() => problem = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
          body: SafeArea(
              child: ListView(padding: const EdgeInsets.all(24), children: [
        Text('Verify sign-in',
            style: Theme.of(context).textTheme.headlineMedium),
        const SizedBox(height: 20),
        TextField(
            decoration: const InputDecoration(labelText: 'Authenticator code'),
            maxLength: 6,
            keyboardType: TextInputType.number,
            onChanged: (v) => setState(() => code = v)),
        if (problem.isNotEmpty) Text(problem),
        FilledButton(
            onPressed:
                busy || !RegExp(r'^\d{6}$').hasMatch(code) ? null : verify,
            child: Text(busy ? 'Checking…' : 'Verify')),
        TextButton(
            onPressed: () => auth.signOut(scope: SignOutScope.local),
            child: const Text('Sign out'))
      ])));
}

class _Application extends StatefulWidget {
  const _Application({required this.onRefresh});
  final Future<void> Function() onRefresh;
  @override
  State<_Application> createState() => _ApplicationState();
}

class _ApplicationState extends State<_Application> {
  final api = WorkflowApi(
      () => Supabase.instance.client.auth.currentSession?.accessToken);
  String role = 'operator', proof = '', city = '', problem = '';
  bool busy = false;
  Map<String, dynamic>? current;
  @override
  void initState() {
    super.initState();
    refresh();
  }

  @override
  void dispose() {
    api.close();
    super.dispose();
  }

  Future<void> refresh({bool submit = false}) async {
    if (busy) return;
    setState(() {
      busy = true;
      problem = '';
    });
    try {
      if (submit) await api.act('applyForRole', [role, proof, city]);
      final data = await api.load();
      if (mounted) {
        setState(() {
          current = data['applications']?.firstOrNull;
          if (current?['role'] == 'evaluator') role = 'evaluator';
        });
      }
    } catch (e) {
      if (mounted) setState(() => problem = readableError(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
          body: SafeArea(
              child: ListView(padding: const EdgeInsets.all(24), children: [
        const Text('YOUR ACCOUNT', style: entryLabel),
        const SizedBox(height: 6),
        const Text('Workspace access', style: entryTitle),
        const SizedBox(height: 18),
        if (busy) const LinearProgressIndicator(),
        if (problem.isNotEmpty)
          FieldNotice(
              title: 'Cannot update application',
              message: problem,
              warning: true,
              onRetry: refresh),
        if (!busy && current?['status'] == 'pending')
          const FieldNotice(
              title: 'Under review',
              message:
                  'Your request has been saved. An administrator will review it.')
        else if (!busy && problem.isEmpty && api.configured) ...[
          if (current?['status'] == 'rejected')
            Text('Review feedback · ${current?["reason"]}'),
          DropdownButtonFormField<String>(
              initialValue: role,
              decoration: const InputDecoration(labelText: 'Requested role'),
              items: const [
                DropdownMenuItem(value: 'operator', child: Text('Grower')),
                DropdownMenuItem(
                    value: 'evaluator', child: Text('Quality evaluator'))
              ],
              onChanged: (v) => setState(() => role = v!)),
          const SizedBox(height: 12),
          TextField(
              maxLength: 64,
              decoration: InputDecoration(
                  labelText: role == 'operator'
                      ? 'Controller serial'
                      : 'Accreditation or faculty ID'),
              onChanged: (v) => setState(() => proof = v.trim())),
          TextField(
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'City'),
              onChanged: (v) => setState(() => city = v.trim())),
          FilledButton(
              onPressed: busy ||
                      staffProofError(role, proof) != null ||
                      city.length < 2
                  ? null
                  : () => refresh(submit: true),
              child: const Text('Submit for review'))
        ],
        TextButton(
            onPressed: busy
                ? null
                : () async {
                    await widget.onRefresh();
                    if (mounted) await refresh();
                  },
            child: const Text('Check access again')),
        TextButton(
            onPressed: () => Supabase.instance.client.auth
                .signOut(scope: SignOutScope.local),
            child: const Text('Sign out'))
      ])));
}
