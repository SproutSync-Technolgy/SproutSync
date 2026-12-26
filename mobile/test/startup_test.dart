import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sproutsync_mobile/core/theme/sprout_theme.dart';
import 'package:sproutsync_mobile/startup.dart';

Widget app(Future<void> Function(bool) connect) => MaterialApp(
  theme: fieldTheme(),
  home: StartupGate(initialize: connect, child: const Text('Session checks')),
);

void main() {
  testWidgets('draws the branded first frame before awaiting Android storage', (
    tester,
  ) async {
    final wait = Completer<void>();
    await tester.pumpWidget(app((_) => wait.future));
    expect(find.text('SproutSync'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Session checks'), findsNothing);
    await tester.pump(const Duration(seconds: 13));
    expect(find.textContaining('taking longer'), findsOneWidget);
    wait.complete();
    await tester.pumpAndSettle();
    expect(find.text('Session checks'), findsOneWidget);
  });

  testWidgets('failed launch can be retried without exposing raw errors', (
    tester,
  ) async {
    int calls = 0;
    await tester.pumpWidget(
      app((temporary) async {
        expect(temporary, isFalse);
        if (++calls == 1) throw StateError('private native diagnostic');
      }),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('private native'), findsNothing);
    expect(find.textContaining('Continue without'), findsNothing);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(calls, 2);
    expect(find.text('Session checks'), findsOneWidget);
  });

  testWidgets(
    'locked storage requires a choice and still runs authentication',
    (tester) async {
      final attempts = <bool>[];
      await tester.pumpWidget(
        app((temporary) async {
          attempts.add(temporary);
          if (!temporary) throw const SessionStorageUnavailable();
        }),
      );
      await tester.pumpAndSettle();
      expect(find.text('Session checks'), findsNothing);
      await tester.tap(find.text('Continue without saving sign-in'));
      await tester.pumpAndSettle();
      expect(attempts, [false, true]);
      expect(find.text('Session checks'), findsOneWidget);
    },
  );
}
