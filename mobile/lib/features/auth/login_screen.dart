import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../auth_redirect.dart';
import '../../core/network/mobile_api_client.dart';
import '../../core/validation/validators.dart';
import '../../core/theme/sprout_tokens.dart';
import '../../app/field_app.dart';
import '../onboarding/onboarding_screen.dart';
import 'entry_screen.dart';

/// Translate errors without exposing raw server responses.
String readableError(Object error) => error is ApiFailure
    ? error.message
    : error is AuthException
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
    browsing = step == 'buyer';
    if (browsing) step = 'welcome';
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
        await client.auth.signInWithPassword(
          email: address,
          password: password.text,
        );
      } else if (step == 'recovery') {
        await client.auth.verifyOTP(
          email: address,
          token: code.text.trim(),
          type: OtpType.recovery,
        );
        if (mounted) {
          timer?.cancel();
          code.clear();
          setState(() => step = 'password');
        }
      } else if (step == 'reset') {
        await client.auth.resetPasswordForEmail(
          address,
          redirectTo: authCallbackUrl(),
        );
        if (mounted) {
          setState(() => step = 'recovery');
          startCooldown();
        }
      } else if (step == 'password') {
        await client.auth.updateUser(UserAttributes(password: password.text));
        await client.auth.signOut(scope: SignOutScope.local);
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
      await client.auth.resetPasswordForEmail(
        email.text.trim(),
        redirectTo: authCallbackUrl(),
      );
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
      final api = MobileApi(() => null);
      try {
        final config = await api.send('config', guest: true);
        if (config['google_existing_only'] != true) {
          throw const ApiFailure(
            'GOOGLE_DISABLED',
            'Google sign-in is unavailable on this server. Use your approved email and password.',
          );
        }
      } finally {
        api.close();
      }
      final opened = await client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: authCallbackUrl(),
        authScreenLaunchMode: authBrowserLaunchMode(),
      );
      if (!opened && mounted) {
        setState(
          () => error =
              'Could not open Google sign-in. Install or enable a web browser and try again.',
        );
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
    if (browsing) {
      return BuyerDirectory(
        onExit: () => setState(() => browsing = false),
        onSignIn: () => enter('roles'),
      );
    }
    final choices = step == 'welcome' || step == 'roles';
    final canGoBack =
        !busy &&
        step != 'password' &&
        step != 'welcome' &&
        !(step == 'login' && entryRole == null);
    void back() => enter(
      step == 'roles'
          ? 'welcome'
          : step == 'login'
          ? 'roles'
          : 'login',
    );
    return PopScope(
      canPop: !canGoBack && !busy,
      onPopInvokedWithResult: (popped, _) {
        if (!popped && canGoBack) back();
      },
      child: TweenAnimationBuilder<double>(
        key: ValueKey(step),
        tween: Tween(begin: 0, end: 1),
        duration: Duration(
          milliseconds: MediaQuery.disableAnimationsOf(context) ? 0 : 180,
        ),
        curve: Curves.easeOut,
        builder: (context, t, child) =>
            Transform.translate(offset: Offset(12 * (1 - t), 0), child: child),
        child: choices
            ? EntryChoices(
                roles: step == 'roles',
                onBack: back,
                onSelect: (next) => enter(next == 'staff' ? 'roles' : next),
              )
            : credentials(context, canGoBack ? back : null),
      ),
    );
  }

  Widget credentials(BuildContext context, VoidCallback? back) {
    final verify = step == 'recovery';
    final title = {
      'login': 'Welcome back',
      'reset': 'Reset password',
      'recovery': 'Verify reset code',
      'password': 'New password',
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
                            backgroundColor: Colors.white,
                          ),
                          onPressed: back,
                          tooltip: 'Back',
                          icon: const Icon(Icons.arrow_back, size: 20),
                        ),
                      )
                    else
                      Row(
                        children: [
                          Image.asset(
                            'assets/logo.png',
                            width: 36,
                            height: 36,
                            cacheWidth: 108,
                          ),
                          const SizedBox(width: 8),
                          const Expanded(
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  'SproutSync',
                                  style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                          ),
                          if (step == 'login')
                            Expanded(
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: TextButton(
                                  onPressed: busy
                                      ? null
                                      : () => WelcomeFlow.replay(context),
                                  child: const Text('View tour'),
                                ),
                              ),
                            ),
                        ],
                      ),
                    const SizedBox(height: 18),
                    if (entryRole != null && step == 'login')
                      const Padding(
                        padding: EdgeInsets.only(bottom: 6),
                        child: Text('STEP 2 OF 2 · SIGN IN', style: entryLabel),
                      ),
                    Text(title, style: entryTitle),
                    if (step == 'login' && entryRole == null)
                      const Padding(
                        padding: EdgeInsets.only(top: 5),
                        child: Text(
                          'Sign in to manage trays or review quality checks.',
                          style: TextStyle(
                            color: FieldColors.muted,
                            fontSize: 14,
                          ),
                        ),
                      ),
                    const SizedBox(height: 14),
                    if (entryRole != null && step == 'login')
                      Container(
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: FieldColors.border),
                        ),
                        padding: const EdgeInsets.only(
                          left: 10,
                          top: 4,
                          bottom: 4,
                        ),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 18,
                              backgroundColor: FieldColors.ink,
                              child: Icon(
                                entryRole == 'operator'
                                    ? Icons.spa_outlined
                                    : Icons.assignment_turned_in_outlined,
                                color: FieldColors.lime,
                                size: 17,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                entryRole == 'operator'
                                    ? 'Signing in as a grower'
                                    : 'Signing in as a quality checker',
                                style: const TextStyle(fontSize: 13),
                              ),
                            ),
                            TextButton(
                              onPressed: busy ? null : () => enter('roles'),
                              child: const Text('Change'),
                            ),
                          ],
                        ),
                      )
                    else if (step == 'login')
                      Material(
                        color: FieldColors.mint,
                        borderRadius: BorderRadius.circular(18),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(18),
                          onTap: busy ? null : () => enter('buyer'),
                          child: const Padding(
                            padding: EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 14,
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  Icons.shopping_basket_outlined,
                                  color: FieldColors.forest,
                                  size: 21,
                                ),
                                SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    'Browse growers as a guest',
                                    style: TextStyle(
                                      color: FieldColors.ink,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                Icon(
                                  Icons.arrow_forward,
                                  color: FieldColors.forest,
                                  size: 19,
                                ),
                              ],
                            ),
                          ),
                        ),
                      )
                    else
                      Text(
                        verify
                            ? 'Open the link sent to ${email.text}. If the email contains a code, enter it here.'
                            : switch (step) {
                                'reset' =>
                                  'Enter your email to reset your password.',
                                _ => 'Choose a new password for your account.',
                              },
                        style: const TextStyle(color: FieldColors.muted),
                      ),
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
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.email],
                        decoration: const InputDecoration(
                          prefixIcon: Icon(
                            Icons.mail_outline_rounded,
                            size: 20,
                          ),
                          hintText: 'name@example.com',
                          labelText: 'Email address',
                        ),
                        validator: (v) =>
                            v != null &&
                                RegExp(
                                  r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
                                ).hasMatch(v.trim())
                            ? null
                            : 'Enter a valid email',
                      ),
                    if (verify)
                      TextFormField(
                        controller: code,
                        textInputAction: TextInputAction.done,
                        onFieldSubmitted: (_) => submit(),
                        enabled: !busy,
                        keyboardType: TextInputType.number,
                        autofillHints: const [AutofillHints.oneTimeCode],
                        maxLength: 8,
                        decoration: const InputDecoration(
                          labelText: 'Verification code',
                        ),
                        validator: (v) => RegExp(r'^\d{6,8}$').hasMatch(v ?? '')
                            ? null
                            : 'Enter the code from your email',
                      ),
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
                            size: 20,
                          ),
                          labelText: 'Password',
                          suffixIcon: IconButton(
                            tooltip: showPassword
                                ? 'Hide password'
                                : 'Show password',
                            onPressed: () =>
                                setState(() => showPassword = !showPassword),
                            icon: Icon(
                              showPassword
                                  ? Icons.visibility_off
                                  : Icons.visibility,
                            ),
                          ),
                        ),
                        autofillHints: [
                          step == 'login'
                              ? AutofillHints.password
                              : AutofillHints.newPassword,
                        ],
                        validator: (v) => step == 'login'
                            ? ((v ?? '').isEmpty
                                  ? 'Enter your password.'
                                  : null)
                            : passwordError(v ?? ''),
                      ),
                      if (step != 'login') ...[
                        const SizedBox(height: 16),
                        TextFormField(
                          controller: confirmation,
                          textInputAction: TextInputAction.done,
                          onFieldSubmitted: (_) => submit(),
                          enabled: !busy,
                          obscureText: !showPassword,
                          decoration: const InputDecoration(
                            labelText: 'Confirm password',
                          ),
                          validator: (v) => v == password.text
                              ? null
                              : 'Passwords do not match',
                        ),
                      ],
                    ],
                    if (step == 'login')
                      Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton(
                          onPressed: busy ? null : () => enter('reset'),
                          child: const Text('Forgot password?'),
                        ),
                      ),
                    if (error != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Text(
                          error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: busy ? null : submit,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: busy
                            ? const SizedBox.square(
                                dimension: 21,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  semanticsLabel: 'Please wait…',
                                ),
                              )
                            : Text(
                                verify
                                    ? 'Verify code'
                                    : step == 'password'
                                    ? 'Save password'
                                    : step == 'login'
                                    ? 'Sign in'
                                    : step == 'reset'
                                    ? 'Send reset email'
                                    : title,
                              ),
                      ),
                    ),
                    if (verify)
                      TextButton(
                        onPressed: busy || cooldown > 0 ? null : resend,
                        child: Text(
                          cooldown > 0
                              ? 'Resend in ${cooldown}s'
                              : 'Resend code',
                        ),
                      ),
                    if (step == 'login') ...[
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 16),
                        child: Row(
                          children: [
                            Expanded(child: Divider()),
                            Expanded(
                              flex: 3,
                              child: Padding(
                                padding: EdgeInsets.symmetric(horizontal: 12),
                                child: Text(
                                  'or continue with',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: FieldColors.muted,
                                  ),
                                ),
                              ),
                            ),
                            Expanded(child: Divider()),
                          ],
                        ),
                      ),
                      OutlinedButton(
                        onPressed: busy ? null : signInWithGoogle,
                        child: const Padding(
                          padding: EdgeInsets.all(12),
                          child: Text('Continue with Google'),
                        ),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Use an existing approved SproutSync account. Staff accounts are created on the web portal.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13,
                          color: FieldColors.muted,
                        ),
                      ),
                    ],
                    if (!['login', 'password'].contains(step))
                      TextButton(
                        onPressed: busy
                            ? null
                            : () => setState(() {
                                step = 'login';
                                error = null;
                              }),
                        child: const Text('Back to sign in'),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
