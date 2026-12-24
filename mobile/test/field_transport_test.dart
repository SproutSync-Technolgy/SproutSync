import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sproutsync_mobile/field_data.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void main() {
  test(
      'loads both chambers in a single current-state request, keeping owner isolation',
      () async {
    final requests = <String>[];
    var failLive = false;
    final transport = MockClient((request) async {
      final table = request.url.pathSegments.last;
      requests.add(table);
      Object body = [];
      if (table == 'batches') {
        expect(request.url.queryParameters['select'],
            contains('trays(position,device_id)'));
        body = [
          {
            'id': 20,
            'tray_id': 46,
            'assigned_tray': {'device_id': 7, 'position': 1}
          }
        ];
      } else if (table == 'devices') {
        body = [
          {'id': 7, 'owner_id': 12},
          {'id': 8, 'owner_id': 12},
          {'id': 9, 'owner_id': 12, 'is_demo': true}
        ];
      } else if (table == 'device_live_state') {
        if (failLive) {
          return http.Response('{"message":"Unavailable"}', 403,
              request: request);
        }
        body = [
          for (final id in [7, 8, 9, 10])
            {
              'device_id': id,
              'owner_id': id == 8 ? 44 : 12,
              'received_at': '2026-12-21T04:00:00Z',
              'stale_seconds': 35,
              'latest': {'device_id': id, 'aggregation': 'raw', 'light_lux': 0}
            }
        ];
      }
      return http.Response(jsonEncode(body), 200,
          request: request, headers: {'content-type': 'application/json'});
    });
    final client = SupabaseClient('https://example.invalid', 'test',
        httpClient: transport);
    final source = SupabaseFieldDataSource(client);
    addTearDown(() async {
      await source.dispose();
      await client.dispose();
    });
    final first = await source.load(12);
    expect(first.unavailable, isEmpty);
    expect(first.records['devices'], hasLength(2));
    expect(first.records['telemetry_readings']!.single['device_id'], 7);
    expect(first.records['batches']!.single['details']['tray'], 1);
    expect(requests.where((t) => t == 'device_live_state'), hasLength(1));
    expect(requests, isNot(contains('telemetry_readings')));
    requests.clear();
    failLive = true;
    final stale = await source.loadLive();
    expect(requests, unorderedEquals(['devices', 'device_live_state']));
    expect(stale.unavailable, contains('telemetry readings'));
    expect(stale.records.containsKey('telemetry_readings'), isFalse);
  });
}
