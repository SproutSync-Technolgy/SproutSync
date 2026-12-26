import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'app/session_gate.dart';
import 'core/theme/sprout_theme.dart';
import 'startup.dart';
import 'core/auth/secure_session_store.dart';

/// Public project URL supplied when building the application.
const supabaseUrl = String.fromEnvironment('SUPABASE_URL');

/// Public client key; database policies enforce account access.
const supabaseKey = String.fromEnvironment('SUPABASE_ANON_KEY');

/// Mount the native UI before reading any platform storage or session.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    SproutSyncMobileApp(
      configured: supabaseUrl.isNotEmpty && supabaseKey.isNotEmpty,
    ),
  );
}

Future<void> _connect(bool temporary) async {
  final LocalStorage store = temporary
      ? const EmptyLocalStorage()
      : SecureSessionStore(supabaseUrl);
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
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.eco, size: 64, color: Color(0xFF1F6F45)),
                        SizedBox(height: 20),
                        Text(
                          'Welcome to SproutSync',
                          style: TextStyle(
                            fontSize: 25,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        SizedBox(height: 12),
                        Text(
                          'Configure SUPABASE_URL and SUPABASE_ANON_KEY to connect this mobile build.',
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
