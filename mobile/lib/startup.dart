import 'dart:async';
import 'package:flutter/material.dart';
import 'core/theme/sprout_tokens.dart';

/// The user's encrypted credentials could not be read on this device.
class SessionStorageUnavailable implements Exception {
  /// Never surface the underlying platform exception or any token.
  const SessionStorageUnavailable();
}

/// Renders the first frame before connecting native plugins.
class StartupGate extends StatefulWidget {
  /// [child] is mounted only after [initialize] succeeds.
  const StartupGate({super.key, required this.initialize, required this.child});

  /// When true, the user has opted in to a memory-only session.
  final Future<void> Function(bool temporary) initialize;

  /// Protected by the normal session, profile and access checks.
  final Widget child;

  @override
  State<StartupGate> createState() => _StartupGateState();
}

class _StartupGateState extends State<StartupGate> {
  bool ready = false;
  bool failed = false;
  bool locked = false;
  bool slow = false;
  Timer? watchdog;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(start());
    });
  }

  Future<void> start({bool temporary = false}) async {
    setState(() {
      failed = false;
      slow = false;
      locked = false;
    });
    watchdog?.cancel();
    watchdog = Timer(const Duration(seconds: 12), () {
      if (mounted) setState(() => slow = true);
    });
    try {
      await widget.initialize(temporary);
      if (mounted) setState(() => ready = true);
    } catch (error) {
      if (mounted) {
        setState(() {
          failed = true;
          locked = error is SessionStorageUnavailable;
        });
      }
    } finally {
      watchdog?.cancel();
    }
  }

  @override
  void dispose() {
    watchdog?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (ready) return widget.child;
    return Scaffold(
      backgroundColor: FieldColors.deep,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 360),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: Image.asset(
                      'assets/logo.png',
                      width: 84,
                      height: 84,
                      errorBuilder: (_, error, stack) => const Icon(
                        Icons.spa,
                        size: 72,
                        color: FieldColors.forest,
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'SproutSync',
                    style: TextStyle(
                      fontFamily: 'Fraunces',
                      fontWeight: FontWeight.w700,
                      fontSize: 34,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 24),
                  if (!failed && !slow)
                    const SizedBox(
                      width: 32,
                      height: 32,
                      child: CircularProgressIndicator(
                        strokeWidth: 3,
                        color: FieldColors.lime,
                        semanticsLabel: 'Opening SproutSync',
                      ),
                    ),
                  if (failed || slow) ...[
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        locked
                            ? 'We couldn’t open your saved sign-in. Unlock your phone and try again, or sign in just for this visit.'
                            : failed
                            ? 'We couldn’t open the app. Check your connection and try again.'
                            : 'Opening is taking longer than usual. If this continues, close and reopen SproutSync.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 16,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    if (failed) ...[
                      const SizedBox(height: 20),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: FieldColors.lime,
                          foregroundColor: FieldColors.ink,
                        ),
                        onPressed: () => start(),
                        child: const Text('Try again'),
                      ),
                      if (locked)
                        TextButton(
                          style: TextButton.styleFrom(
                            foregroundColor: Colors.white,
                          ),
                          onPressed: () => start(temporary: true),
                          child: const Text('Continue without saving sign-in'),
                        ),
                    ],
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
