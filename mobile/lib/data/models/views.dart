part of '../../app/field_app.dart';

List<Json> _rows(dynamic list) =>
    list is List ? list.whereType<Json>().toList(growable: false) : const [];
String _value(dynamic v, [String fallback = '—']) =>
    v == null || v.toString().trim().isEmpty ? fallback : v.toString();
DateTime? _time(dynamic v) => DateTime.tryParse(v.toString())?.toLocal();
String _date(dynamic v) {
  final d = _time(v);
  if (d == null) return 'Not recorded';
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return '${d.day} ${months[d.month - 1]} ${d.year} · ${d.hour.toString().padLeft(2, "0")}:${d.minute.toString().padLeft(2, "0")}';
}

String _metric(dynamic v, String unit) =>
    v is num ? '${v.toStringAsFixed(1)}$unit' : 'No reading';
String _titleCase(dynamic s) => s
    .toString()
    .replaceAll('_', ' ')
    .replaceAllMapped(RegExp('([a-z])([A-Z])'), (m) => '${m[1]} ${m[2]}')
    .replaceFirstMapped(RegExp('[a-z]'), (m) => m[0]!.toUpperCase());

class _Store {
  _Store(Json j)
    : raw = Map.unmodifiable(j),
      id = j['id'].toString(),
      name = j['store_name'] as String,
      price = (j['price_per_kg'] as num).toDouble(),
      score = j['rating_average'] as num?;
  final Json raw;
  final String id, name;
  final double price;
  final num? score;
  String get stock => switch (raw['availability']) {
    'available' => 'In stock',
    'limited' => 'Limited stock',
    _ => 'Sold out',
  };
  String get address =>
      [raw['pickup'], raw['city']].whereType<String>().join(', ');
  String get rate => score == null
      ? 'No ratings yet'
      : '★ ${score!.toStringAsFixed(1)} · ${raw["rating_count"]} ratings';
  String get cost => '₱${price.toStringAsFixed(price % 1 == 0 ? 0 : 2)}/kg';
}

class _Batch {
  _Batch(Json j)
    : raw = Map.unmodifiable(j),
      details = Map.unmodifiable(j['details'] ?? {}),
      id = j['id'] as int,
      code = j['code'] as String,
      stage = j['stage'] as String;
  final Json raw, details;
  final int id;
  final String code, stage;
  bool get active => raw['status'] == 'active';
  bool get ready => stage == 'ready' || stage == 'harvested';
  String get tray =>
      details['tray'] == null ? 'No tray' : 'Tray ${details["tray"]}';
  int get day =>
      DateTime.now()
          .difference(_time(raw['started_at']) ?? DateTime.now())
          .inDays +
      1;
  int? get total => _time(
    raw['target_harvest_at'],
  )?.difference(_time(raw['started_at']) ?? DateTime.now()).inDays;
  String get age =>
      total == null || total! <= 0 ? 'Day $day' : 'Day $day of $total';
}

class _Check {
  _Check(Json j)
    : raw = Map.unmodifiable(j),
      status = j['status'] as String,
      id = j['id'].toString(),
      batch = j['batchId'] as int;
  final Json raw;
  final String status, id;
  final int batch;
  bool get rated => status == 'completed';
  String get label => rated
      ? '${raw["rating"]} / 5'
      : status == 'pending'
      ? 'New'
      : 'Checking';
}

class _Chamber {
  _Chamber(Json j)
    : raw = Map.unmodifiable(j),
      latest = Map.unmodifiable(j['latest'] ?? {}),
      id = j['id'] as int;
  final Json raw, latest;
  final int id;
  bool get fresh {
    final at = _time(raw['received_at']);
    if (raw['online'] != true || at == null) return false;
    final age = DateTime.now().difference(at);
    return !age.isNegative && age.inSeconds <= (raw['stale_seconds'] ?? 30);
  }

  String get name => _value(raw['name'], 'Chamber');
}

class _Staff {
  _Staff(Json j)
    : data = Map.unmodifiable(j),
      id = j['id'] as int,
      name = j['display_name'] as String,
      grower = j['role'] == 'operator';
  final Json data;
  final int id;
  final String name;
  final bool grower;
  String get initials => name
      .split(RegExp(r'\s+'))
      .where((s) => s.isNotEmpty)
      .take(2)
      .map((v) => v.characters.first)
      .join()
      .toUpperCase();
}

class _Snapshot {
  _Snapshot(Json j)
    : data = Map.unmodifiable(j),
      batches = _rows(j['batches']).map(_Batch.new).toList(growable: false),
      checks = _rows(j['evaluations']).map(_Check.new).toList(growable: false),
      devices = _rows(j['chambers']).map(_Chamber.new).toList(growable: false);
  final Json data;
  final List<_Batch> batches;
  final List<_Check> checks;
  final List<_Chamber> devices;
  List<Json> get alerts => _rows(data['alerts']);
}
