import 'dart:async';
import 'workflow_api.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// One persisted, policy-filtered mobile record.
typedef FieldRecord = Map<String, dynamic>;

/// Sources used by the field app, rather than an entire reporting warehouse.
const fieldTables = [
  'batches',
  'devices',
  'alerts',
  'telemetry_readings',
  'irrigation_schedules',
  'evidence_records',
  'evaluations',
  'maintenance_records',
];

/// A refresh can succeed for some sources while another source is unavailable.
class FieldSnapshot {
  /// Creates a snapshot without replacing failed sources with empty lists.
  const FieldSnapshot(this.records,
      {this.preferences, this.unavailable = const []});

  /// Only successfully fetched sources are included.
  final Map<String, List<FieldRecord>> records;

  /// Saved in-app notification preferences, if available.
  final FieldRecord? preferences;

  /// Human-readable source names that failed to refresh.
  final List<String> unavailable;
}

/// Data boundary shared by foreground refresh and realtime invalidation.
abstract class FieldDataSource {
  /// Loads authorized records for the signed-in profile.
  Future<FieldSnapshot> load(int userId);

  /// Searches all permitted saved records using the shared server contract.
  Future<List<FieldRecord>> search(String query);

  /// Sends a role-checked action to the application server.
  Future<void> act(String name, List<dynamic> args);

  /// This build has a trusted server for mutations.
  bool get workflowEnabled;

  /// Persists the current user's in-app badge preferences.
  Future<FieldRecord> savePreferences(FieldRecord values);

  /// Changes trigger a debounced refresh; they are never treated as full records.
  Stream<void> get changes;

  /// Releases any realtime connection owned by this source.
  Future<void> dispose();
}

/// Reads through Supabase's authenticated REST API and existing RLS policies.
class SupabaseFieldDataSource implements FieldDataSource {
  /// Uses the current authenticated client; contains no privileged credentials.
  SupabaseFieldDataSource(this.client, {this.onCoreReady});

  /// Makes independent reads usable while a sleeping workflow host wakes up.
  final void Function(FieldSnapshot)? onCoreReady;

  /// Authenticated public client shared with sign-in.
  final SupabaseClient client;
  late final WorkflowApi _api =
      WorkflowApi(() => client.auth.currentSession?.accessToken);
  @override
  bool get workflowEnabled => _api.configured;
  RealtimeChannel? _channel;
  final _events = StreamController<void>.broadcast();

  @override
  Future<List<FieldRecord>> search(String query) async {
    final rows = await client.rpc('search_workspace', params: {
      'query_text': query.trim()
    }).timeout(const Duration(seconds: 10));
    return (rows as List)
        .map((row) => Map<String, dynamic>.from(row as Map))
        .where((row) => row["payload"]?["is_demo"] != true)
        .toList();
  }

  @override
  Future<void> act(String name, List<dynamic> args) => _api.act(name, args);

  @override
  Future<FieldRecord> savePreferences(FieldRecord values) async => await client
      .from('notification_preferences')
      .upsert(values)
      .select()
      .single()
      .timeout(const Duration(seconds: 15));

  @override
  Stream<void> get changes {
    if (_channel == null) {
      var channel = client
          .channel('mobile-field-${DateTime.now().microsecondsSinceEpoch}');
      for (final table in [
        'batches',
        'alerts',
        'evaluations',
        'irrigation_schedules'
      ]) {
        channel = channel.onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: table,
          callback: (_) {
            if (!_events.isClosed) _events.add(null);
          },
        );
      }
      _channel = channel.subscribe();
    }
    return _events.stream;
  }

  Future<List<FieldRecord>> _records(String table) async {
    const order = {
      'batches': 'started_at',
      'irrigation_schedules': 'next_run_at',
      'evidence_records': 'recorded_at',
      'maintenance_records': 'performed_at',
    };
    final rows = <FieldRecord>[];
    // Operational directories stay complete. Recent history is intentionally 50.
    final history = ['evidence_records', 'evaluations', 'maintenance_records']
        .contains(table);
    final pageSize = history ? 50 : 500;
    final deadline = DateTime.now().add(const Duration(seconds: 15));
    for (var offset = 0;; offset += pageSize) {
      final budget = deadline.difference(DateTime.now());
      if (budget <= Duration.zero) {
        throw TimeoutException('Record refresh exceeded its time budget.');
      }
      final page = await client
          .from(table)
          .select(table == 'batches'
              ? '*,assigned_tray:trays(position,device_id)'
              : '*')
          .order(order[table] ?? 'created_at', ascending: false)
          .order('id')
          .range(offset, offset + pageSize - 1)
          .timeout(budget);
      rows.addAll(page.where((row) => row['is_demo'] != true));
      if (history || page.length < pageSize) break;
    }
    return rows;
  }

  /// One RLS-filtered row per chamber. History averages are not live packets.
  Future<FieldSnapshot> loadLive() async {
    final records = <String, List<FieldRecord>>{};
    final missing = <String>[];
    await Future.wait([
      () async {
        try {
          records['devices'] = await _records('devices');
        } catch (_) {
          missing.add('devices');
        }
      }(),
      () async {
        try {
          final rows = await client
              .from('device_live_state')
              .select('owner_id,device_id,received_at,latest,stale_seconds')
              .timeout(const Duration(seconds: 9));
          records['telemetry_readings'] = currentPackets(rows);
        } catch (_) {
          missing.add('telemetry readings');
        }
      }(),
    ]);
    final allowed = records['devices'];
    if (allowed == null) {
      records.remove('telemetry_readings');
    } else {
      records['telemetry_readings']?.removeWhere((row) => !allowed.any((d) =>
          d['id'] == row['device_id'] && d['owner_id'] == row['owner_id']));
    }
    return FieldSnapshot(records, unavailable: missing);
  }

  @override
  Future<FieldSnapshot> load(int userId) async {
    final result = <String, List<FieldRecord>>{};
    final unavailable = <String>[];
    FieldRecord? preferences;
    var waiting = _api.configured;
    final workflow = () async {
      if (!waiting) return;
      try {
        final items = await _api.load();
        for (final entry in items.entries) {
          result['workflow_${entry.key}'] = entry.value;
        }
      } catch (_) {
        unavailable.add('workflow history');
      } finally {
        waiting = false;
      }
    }();
    await Future.wait([
      loadLive().then((live) {
        result.addAll(live.records);
        unavailable.addAll(live.unavailable);
      }),
      () async {
        try {
          preferences = await client
              .from('notification_preferences')
              .select()
              .eq('user_id', userId)
              .maybeSingle()
              .timeout(const Duration(seconds: 9));
        } catch (_) {
          unavailable.add('notification preferences');
        }
      }(),
      for (final table in fieldTables)
        if (table != 'devices' && table != 'telemetry_readings')
          () async {
            try {
              result[table] =
                  await _records(table).timeout(const Duration(seconds: 15));
            } catch (_) {
              unavailable.add(table.replaceAll('_', ' '));
            }
          }(),
    ]);
    if (waiting) {
      onCoreReady?.call(FieldSnapshot(
          {
            ...result,
            'batches': attachTrayDetails(result['batches'] ?? [], const [])
          },
          preferences: preferences,
          unavailable: [...unavailable]));
    }
    await workflow;
    if (result.containsKey('batches')) {
      result['batches'] = attachTrayDetails(
          result['batches']!, result['workflow_batchDetails'] ?? []);
    }
    return FieldSnapshot(result,
        preferences: preferences, unavailable: unavailable);
  }

  @override
  Future<void> dispose() async {
    if (_channel != null) {
      await client.removeChannel(_channel!);
    }
    _api.close();
    await _events.close();
  }
}

/// True only for recent timestamps, with a small allowance for clock skew.
bool isRecent(dynamic timestamp, DateTime now,
    {Duration age = const Duration(minutes: 5)}) {
  final time = DateTime.tryParse(timestamp?.toString() ?? '');
  if (time == null) return false;
  final elapsed = now.difference(time);
  return elapsed >= const Duration(seconds: -30) && elapsed <= age;
}

/// Compact age text never hides a missing or invalid timestamp.
String readingAge(dynamic timestamp, DateTime now) {
  final time = DateTime.tryParse(timestamp?.toString() ?? '');
  if (time == null) return 'Time unavailable';
  final seconds = now.difference(time).inSeconds;
  if (seconds < -30) return 'Device clock ahead';
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return '${seconds ~/ 60} min ago';
  if (seconds < 86400) return '${seconds ~/ 3600} hr ago';
  return '${seconds ~/ 86400} days ago';
}

/// Resolves a printed raw identifier or an explicitly supported SproutSync URI.
/// External URLs are never opened, fetched, or interpreted as arbitrary records.
String labelIdentity(String value) {
  final trimmed = value.trim();
  final uri = Uri.tryParse(trimmed);
  if (uri != null && uri.hasScheme) {
    if (uri.scheme != 'sproutsync' || !['batch', 'device'].contains(uri.host)) {
      return '';
    }
    return uri.pathSegments.join('/').trim();
  }
  return trimmed;
}

/// Normalize only the current packet of the same device. Keep zero readings intact.
List<FieldRecord> currentPackets(List<FieldRecord> rows) {
  final packets = <FieldRecord>[];
  for (final row in rows) {
    final packet = row['latest'];
    if (packet is! Map ||
        packet.isEmpty ||
        packet['is_demo'] == true ||
        packet['device_id'] != row['device_id'] ||
        packet['aggregation'] != 'raw') {
      continue;
    }
    packets.add({
      ...Map<String, dynamic>.from(packet),
      'owner_id': row['owner_id'],
      'received_at': row['received_at'],
      'stale_seconds': row['stale_seconds']
    });
  }
  return packets;
}

/// A tray foreign key is not a position. Prefer the current physical assignment.
List<FieldRecord> attachTrayDetails(
    List<FieldRecord> batches, List<FieldRecord> details) {
  final index = {for (final detail in details) '${detail['batchId']}': detail};
  return batches.map((batch) {
    final fields = <String, dynamic>{...?index['${batch['id']}']};
    final linked = batch['assigned_tray'];
    if (linked is Map && const [1, 2, 3].contains(linked['position'])) {
      fields['tray'] = linked['position'];
      fields['deviceId'] = linked['device_id'];
    }
    return {...batch, 'details': fields.isEmpty ? null : fields};
  }).toList();
}
