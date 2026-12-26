import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// An input barrier covering the complete private navigator, including dialogs.
class IdleSessionWatcher extends StatefulWidget {
  /// Only mount for approved staff.
  const IdleSessionWatcher({
    super.key,
    required this.child,
    required this.onExit,
    this.clock,
    this.timeout = const Duration(minutes: 15),
    this.warning = const Duration(minutes: 1),
  });

  /// Private route tree.
  final Widget child;

  /// Clear session and dispose private routes.
  final VoidCallback onExit;

  /// Replace wall time for lifecycle tests.
  final DateTime Function()? clock;

  /// Maximum idle time including background time.
  final Duration timeout;

  /// Countdown duration.
  final Duration warning;
  @override
  State<IdleSessionWatcher> createState() => _IdleState();
}

class _IdleState extends State<IdleSessionWatcher> with WidgetsBindingObserver {
  Timer? timer;
  late DateTime last;
  int? count;
  bool leaving = false;
  DateTime get now => widget.clock?.call() ?? DateTime.now();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    HardwareKeyboard.instance.addHandler(keyEvent);
    last = now;
    arm();
  }

  bool keyEvent(KeyEvent e) {
    if (e is KeyDownEvent) touch();
    return false;
  }

  void touch() {
    if (count != null || leaving) return;
    if (now.difference(last) >= widget.timeout - widget.warning) {
      tick();
      return;
    }
    last = now;
  }

  void arm() {
    timer?.cancel();
    timer = Timer(widget.timeout - widget.warning - now.difference(last), tick);
  }

  void exit() {
    if (leaving) return;
    leaving = true;
    timer?.cancel();
    widget.onExit();
  }

  void tick() {
    if (!mounted || leaving) return;
    final left = widget.timeout - now.difference(last);
    if (left <= Duration.zero) {
      exit();
      return;
    }
    if (left > widget.warning) {
      arm();
      return;
    }
    setState(() => count = (left.inMilliseconds / 1000).ceil());
    timer?.cancel();
    timer = Timer(const Duration(seconds: 1), tick);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      tick();
    }
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive) {
      final ms = last.millisecondsSinceEpoch;
      unawaited(
        SharedPreferences.getInstance().then(
          (p) => p.setInt('staffLastActive', ms),
        ),
      );
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    HardwareKeyboard.instance.removeHandler(keyEvent);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: count == null,
    child: Stack(
      fit: StackFit.expand,
      children: [
        ExcludeFocus(
          excluding: count != null,
          child: ExcludeSemantics(
            excluding: count != null,
            child: Listener(
              behavior: HitTestBehavior.translucent,
              onPointerDown: (_) => touch(),
              onPointerSignal: (_) => touch(),
              onPointerMove: (_) => touch(),
              child: widget.child,
            ),
          ),
        ),
        if (count != null) ...[
          const ModalBarrier(dismissible: false, color: Colors.black54),
          AlertDialog(
            scrollable: true,
            title: const Text('Still there?'),
            content: Text(
              'For your safety, SproutSync will sign you out in ${count}s.',
            ),
            actions: [
              TextButton(onPressed: exit, child: const Text('Sign out now')),
              FilledButton(
                onPressed: () {
                  if (now.difference(last) >= widget.timeout) {
                    exit();
                    return;
                  }
                  setState(() {
                    count = null;
                    last = now;
                  });
                  arm();
                },
                child: const Text('Stay signed in'),
              ),
            ],
          ),
        ],
      ],
    ),
  );
}
