part of '../../app/field_app.dart';

class _BuyerRepository {
  _BuyerRepository(this.api);
  final MobileApi api;
  Future<Json> list(Map<String, String> filters) =>
      api.send('stores', guest: true, query: filters);
  Future<_Store> detail(String id) async =>
      _Store(await api.send('stores/$id', guest: true));
  Future<Json> report(String id, String reason, String message) => api.send(
    'stores/$id/report',
    method: 'POST',
    guest: true,
    body: {'reason': reason, 'details': message, 'confirmed': true},
  );
}

class _StaffRepository {
  _StaffRepository(this.api, this.grower);
  final MobileApi api;
  final bool grower;
  Future<_Snapshot> load() async =>
      _Snapshot(await api.send(grower ? 'grower/home' : 'evaluator/home'));
  Future<Json> more(int offset) => api.send(
    grower ? 'grower/trays' : 'evaluator/requests',
    query: {'offset': '$offset'},
  );
  Future<Json> detail(int id) => api.send('grower/batches/$id');
  Future<Json> act(String action, List<Object?> args) =>
      api.send('actions/$action', method: 'POST', body: {'args': args});
  Future<Json> post(String path, Json data) =>
      api.send(path, method: 'POST', body: data);
  Future<Json> history(int? cursor) => api.send(
    'grower/history',
    query: {if (cursor != null) 'before': '$cursor'},
  );
  Future<Json> command(int device, String command) => post(
    'grower/chambers/$device/water-now',
    {'action': command, 'confirmed_safe': true},
  );
}
