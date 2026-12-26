import 'dart:async';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../core/network/mobile_api_client.dart';
import '../features/auth/login_screen.dart';
import '../features/onboarding/onboarding_screen.dart';
import 'field_app.dart';
import 'idle_session_watcher.dart';

/// Resolves only previously provisioned staff. Never writes identity records.
class SessionGate extends StatefulWidget {
  /// Watches Supabase token changes.
  const SessionGate({super.key});
  @override
  State<SessionGate> createState() => _Gate();
}

class _Gate extends State<SessionGate> {
  final auth = Supabase.instance.client.auth;
  late final StreamSubscription<AuthState> changes;
  MobileApi? api;
  Json? staff;
  ApiFailure? denied;
  bool checking = false, signedOut = false, recovery = false;
  int serial = 0;
  String? entry;
  String? subject;
  @override
  void initState() {
    super.initState();
    changes = auth.onAuthStateChange.listen(
      (state) {
        if (!mounted) return;
        if (state.event == AuthChangeEvent.passwordRecovery) {
          clear();
          setState(() => recovery = true);
          return;
        }
        if (state.session == null) {
          if (subject != null || recovery) {
            clear();
            setState(() => signedOut = true);
          }
        } else if (!recovery && subject != state.session!.user.id) {
          check(restored: state.event == AuthChangeEvent.initialSession);
        }
      },
      onError: (_) {
        if (mounted) leave();
      },
    );
    if (auth.currentSession != null) check(restored: true);
  }

  void clear() {
    serial++;
    api?.close();
    api = null;
    subject = null;
    staff = null;
    checking = false;
    recovery = false;
  }

  @override
  void dispose() {
    changes.cancel();
    clear();
    super.dispose();
  }

  Future<void> check({bool restored = false}) async {
    if (checking || auth.currentUser == null) return;
    final id = ++serial;
    subject = auth.currentUser!.id;
    api?.close();
    final service = MobileApi(
      () => auth.currentSession?.accessToken,
      onDenied: (error) {
        if (mounted && serial == id) block(error);
      },
    );
    api = service;
    setState(() {
      signedOut = false;
      denied = null;
      checking = true;
    });
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted || id != serial) return;
      final now = DateTime.now().millisecondsSinceEpoch;
      final last = prefs.getInt('staffLastActive');
      if (restored && (last == null || now - last >= 900000 || last > now)) {
        leave();
        return;
      }
      final profile = await service.send('session');
      if (!mounted || id != serial) return;
      if (!['operator', 'evaluator'].contains(profile['role'])) {
        throw const ApiFailure(
          'ROLE_UNSUPPORTED_ON_MOBILE',
          'Use an approved staff account.',
          403,
        );
      }
      await prefs.setInt('staffLastActive', now);
      if (mounted && id == serial) {
        setState(() {
          staff = profile;
          checking = false;
        });
      }
    } catch (e) {
      if (mounted && id == serial) {
        block(
          e is ApiFailure
              ? e
              : const ApiFailure(
                  'NETWORK',
                  'Unable to open this session. Check your connection.',
                ),
        );
      }
    }
  }

  Future<void> localLogout() async {
    try {
      await auth.signOut(scope: SignOutScope.local);
    } catch (_) {
      /* UI stays locked even if remote revocation fails. */
    }
  }

  void block(ApiFailure error) {
    final remove = shouldClearSession(error);
    setState(() {
      if (remove) {
        clear();
      } else {
        staff = null;
        checking = false;
      }
      denied = error;
    });
    if (remove) unawaited(localLogout());
  }

  void leave() {
    setState(() {
      clear();
      denied = null;
      signedOut = true;
    });
    unawaited(localLogout());
  }

  void reset(String step) {
    setState(() {
      clear();
      entry = step;
      denied = null;
      signedOut = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (recovery) {
      return MobileAuth(initialStep: 'password', onRecovered: leave);
    }
    if (checking) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(
            semanticsLabel: 'Checking your access',
          ),
        ),
      );
    }
    if (denied != null || signedOut) {
      final retry = denied != null && !shouldClearSession(denied!);
      return AccessNotice(
        failure: denied,
        onRetry: retry ? check : null,
        onExit: retry ? leave : () => reset('login'),
        onGuest: () => reset('buyer'),
      );
    }
    if (staff == null) {
      return WelcomeFlow(
        skipIntro: entry != null,
        builder: (first) =>
            MobileAuth(initialStep: first ? 'welcome' : entry ?? 'login'),
      );
    }
    final client = api!;
    final identity = staff!;
    final nav = GlobalObjectKey<NavigatorState>(client);
    return IdleSessionWatcher(
      key: ValueKey(subject),
      onExit: leave,
      child: NavigatorPopHandler(
        onPopWithResult: (v) => nav.currentState?.pop(v),
        child: Navigator(
          key: nav,
          onGenerateRoute: (_) => MaterialPageRoute(
            builder: (_) => ScaffoldMessenger(
              child: Workspace(profile: identity, api: client, onExit: leave),
            ),
          ),
        ),
      ),
    );
  }
}

/// Pending applicants can check again. Failed or unknown identities leave no local session.
bool shouldClearSession(ApiFailure e) =>
    e.status == 401 || e.status == 403 && e.code != 'ACCOUNT_PENDING_APPROVAL';

/// Recovery actions never open a private route before a new session check.
class AccessNotice extends StatelessWidget {
  /// Render the signed-out or denied state.
  const AccessNotice({
    super.key,
    this.failure,
    this.onRetry,
    required this.onExit,
    required this.onGuest,
  });

  /// Optional structured refusal.
  final ApiFailure? failure;

  /// Retry only when the token remains valid.
  final VoidCallback? onRetry;

  /// Exit the pending state or try another identity.
  final VoidCallback onExit;

  /// Continue with public data only.
  final VoidCallback onGuest;
  @override
  Widget build(BuildContext context) {
    final title = switch (failure?.code) {
      null => "You're signed out",
      'ADMIN_WEB_ONLY' => 'Use the web admin console',
      'ACCOUNT_NOT_FOUND' => 'Staff account not found',
      'ACCOUNT_PENDING_APPROVAL' => 'Waiting for approval',
      'ACCOUNT_INACTIVE' => 'Account inactive',
      _ => 'Sign-in unavailable',
    };
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.all(24),
            children: [
              const Icon(Icons.lock_outline, size: 42),
              const SizedBox(height: 22),
              Text(
                title,
                style: Theme.of(context).textTheme.headlineMedium,
                textAlign: TextAlign.center,
              ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 18),
                child: Text(
                  failure?.message ??
                      'Your private workspace is closed on this device.',
                  textAlign: TextAlign.center,
                ),
              ),
              if (onRetry != null)
                FilledButton(
                  onPressed: onRetry,
                  child: const Text('Check again'),
                ),
              FilledButton(
                onPressed: onExit,
                child: Text(
                  onRetry != null
                      ? 'Sign out'
                      : failure == null
                      ? 'Sign in again'
                      : 'Try another account',
                ),
              ),
              if (onRetry == null)
                TextButton(
                  onPressed: onGuest,
                  child: const Text('Browse as a buyer'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
