import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// Native encrypted storage, scoped to the Supabase project.
/// Secure device session store scoped to the Supabase project.
class SecureSessionStore extends LocalStorage {
  /// Uses the project-specific session key for one-time migration.
  SecureSessionStore(String url)
    : _key = 'sb-${Uri.parse(url).host.split(".").first}-auth-token';
  final String _key;
  static const _storage = FlutterSecureStorage();

  Future<void>? _initializing;
  String? _current;

  @override
  Future<void> initialize() => _initializing ??= _restore();

  Future<void> _restore() async {
    // Android may delay a key-store read during first unlock. A timed-out
    // read must not remove the legacy session while another attempt starts.
    _current = await _storage
        .read(key: _key)
        .timeout(const Duration(seconds: 4));
    final prefs = await SharedPreferences.getInstance().timeout(
      const Duration(seconds: 2),
    );
    final old = prefs.getString(_key);
    if (old != null) {
      if (_current == null) await persistSession(old);
      await prefs.remove(_key);
    }
  }

  @override
  Future<String?> accessToken() async => _current;
  @override
  Future<bool> hasAccessToken() async => _current?.isNotEmpty == true;
  @override
  Future<void> removePersistedSession() async {
    _current = null;
    await _storage.delete(key: _key);
  }

  @override
  Future<void> persistSession(String value) async {
    await _storage.write(key: _key, value: value);
    _current = value;
  }
}
