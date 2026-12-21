import 'package:flutter/material.dart';
import 'field_data.dart';

/// Shared, purpose-based colors for daylight use on the growing floor.
abstract final class FieldColors {
  /// Primary action and brand.
  static const forest = Color(0xFF007B5A);

  /// Page background.
  static const canvas = Color(0xFFF3F5EF);

  /// Soft background for positive or neutral brand content.
  static const mint = Color(0xFFE7F2EA);

  /// Water and informational content.
  static const water = Color(0xFF235F82);

  /// Warnings; always accompanied by words or icons.
  static const amber = Color(0xFF875500);

  /// Critical conditions and failures.
  static const danger = Color(0xFFB3261E);

  /// Primary text.
  static const ink = Color(0xFF0E2A20);

  /// Highlight on the dark mobile navigation.
  static const lime = Color(0xFFD5F579);

  /// Secondary text with readable contrast on light surfaces.
  static const muted = Color(0xFF52665B);
}

/// A compact status label that does not depend on color perception.
class FieldTag extends StatelessWidget {
  /// Creates a status chip without introducing an extra tap target.
  const FieldTag(this.label, {super.key, this.color = FieldColors.forest});

  /// Human-readable status.
  final String label;

  /// Semantic foreground color.
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
            color: Color.alphaBlend(color.withValues(alpha: .09), Colors.white),
            borderRadius: BorderRadius.circular(10)),
        child: Text(label,
            style: TextStyle(
                color: color, fontSize: 12, fontWeight: FontWeight.w700)),
      );
}

/// Honest source state with an explicit recovery action.
class FieldNotice extends StatelessWidget {
  /// Creates an information or failure notice.
  const FieldNotice(
      {super.key,
      required this.title,
      required this.message,
      this.onRetry,
      this.warning = false});

  /// Short state label.
  final String title;

  /// Explains the state and its consequence.
  final String message;

  /// Explicit retry, when recovery is available.
  final VoidCallback? onRetry;

  /// Whether this is a degraded state.
  final bool warning;
  @override
  Widget build(BuildContext context) => Semantics(
      liveRegion: warning,
      child: Container(
        margin: const EdgeInsets.only(bottom: 16),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
            color: warning ? const Color(0xFFFFF3DC) : FieldColors.mint,
            borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(warning ? Icons.cloud_off_outlined : Icons.info_outline,
                size: 20,
                color: warning ? FieldColors.amber : FieldColors.forest),
            const SizedBox(width: 8),
            Expanded(
                child: Text(title,
                    style: const TextStyle(fontWeight: FontWeight.w700)))
          ]),
          const SizedBox(height: 6),
          Text(message),
          if (onRetry != null)
            TextButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Try again')),
        ]),
      ));
}

/// Initial loading preserves the shape of the page and announces its purpose.
class FieldLoading extends StatelessWidget {
  /// Creates a loading placeholder without a continuously flashing shimmer.
  const FieldLoading({super.key});
  @override
  Widget build(BuildContext context) => Semantics(
      label: 'Loading your chambers and batches',
      liveRegion: true,
      child: ListView(padding: const EdgeInsets.all(20), children: [
        const LinearProgressIndicator(minHeight: 3),
        const SizedBox(height: 28),
        const Text('Getting your workspace ready',
            style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        const Text('Checking chambers, shared batches and alerts.'),
        for (final height in [112.0, 184.0, 104.0])
          Container(
              height: height,
              margin: const EdgeInsets.only(top: 18),
              decoration: BoxDecoration(
                  color: FieldColors.mint,
                  borderRadius: BorderRadius.circular(20))),
      ]));
}

/// Per-chamber reading; no cross-device average or stale-as-live measurement.
class ChamberCard extends StatelessWidget {
  /// Creates a current or explicitly stale chamber summary.
  const ChamberCard(
      {super.key,
      required this.device,
      this.reading,
      this.onTap,
      this.between,
      this.trays = const {},
      this.showConditions = false,
      this.sourceUnavailable = false});

  /// Registered device identity.
  final FieldRecord device;

  /// Latest raw reading for this exact device.
  final FieldRecord? reading;

  /// Opens the device's contextual details.
  final VoidCallback? onTap;

  /// Last read could not be refreshed.
  final bool sourceUnavailable;

  /// Scoped alerts between the current controller status and sensor data.
  final Widget? between;

  /// Saved active batch by physical tray for the grower's overview.
  final Map<int, FieldRecord> trays;

  /// Expand each sensor on Machine, keeping Home compact.
  final bool showConditions;
  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final off = ['SYSTEM OFF', 'POWER OFF', 'OFF'].contains(
        '${reading?['sensor_status'] ?? ''}'
            .replaceAll('_', ' ')
            .replaceAll(RegExp(r'\s+'), ' ')
            .trim()
            .toUpperCase());
    final demo = device['is_demo'] == true;
    final seconds = reading?['stale_seconds'];
    final freshness = Duration(
        seconds:
            seconds is int && seconds >= 5 && seconds <= 3600 ? seconds : 30);
    final online = !sourceUnavailable &&
        !demo &&
        device['status'] == 'online' &&
        isRecent(device['last_seen_at'], now, age: freshness);
    final fresh = online &&
        reading?['is_demo'] != true &&
        isRecent(reading?['received_at'] ?? reading?['recorded_at'], now,
            age: freshness) &&
        isRecent(reading?['recorded_at'], now, age: freshness);
    final status = demo
        ? 'Sample'
        : sourceUnavailable
            ? 'Unavailable'
            : off
                ? 'Controller off'
                : device['status'] == 'fault'
                    ? 'Device fault'
                    : online
                        ? 'Recent heartbeat'
                        : 'No recent heartbeat';
    final readingLabel = sourceUnavailable
        ? 'Last known reading'
        : device['status'] == 'fault'
            ? 'Check sensor'
            : fresh
                ? 'Recent reading'
                : isRecent(reading?['recorded_at'], now)
                    ? 'Check connection'
                    : 'Older reading';
    String metric(String key, String suffix) => !off && reading?[key] is num
        ? '${(reading![key] as num).toStringAsFixed(1)}$suffix'
        : '—';
    if (showConditions) {
      final measurements = [
        ('Air warmth', 'temperature_c', '°C', Icons.thermostat_outlined),
        ('Air moisture', 'humidity_percent', '%', Icons.water_drop_outlined),
        (
          'Water temperature',
          'water_temperature_c',
          '°C',
          Icons.waves_outlined
        ),
        ('Light', 'light_lux', ' lx', Icons.light_mode_outlined),
        ('Clean water', 'water_level_percent', '%', Icons.water_outlined),
        ('Used water', 'wastewater_level_percent', '%', Icons.opacity_outlined),
      ];
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Card(
            color: FieldColors.ink,
            clipBehavior: Clip.antiAlias,
            child: InkWell(
                onTap: onTap,
                child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Row(children: [
                      Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                            const Text('MACHINE HEALTH',
                                style: TextStyle(
                                    color: FieldColors.lime,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 11,
                                    letterSpacing: 1.2)),
                            const SizedBox(height: 6),
                            Text('${device["name"] ?? "Chamber"}',
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 19)),
                            Text(status,
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w600)),
                            if (reading != null)
                              Text(
                                  '$readingLabel · ${readingAge(reading!["recorded_at"], now)}',
                                  style: const TextStyle(
                                      color: Color(0xffdaebde), fontSize: 12))
                          ])),
                      const Icon(Icons.chevron_right, color: Colors.white)
                    ])))),
        if (between != null) between!,
        const SizedBox(height: 12),
        const Text('Conditions',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        if (reading == null || off)
          Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Text(off
                  ? 'The controller is off. No live measurements.'
                  : 'No sensor readings available.'))
        else ...[
          if (!fresh)
            const Text(
                'Check the chamber before acting. Readings may be outdated.',
                style: TextStyle(color: FieldColors.amber)),
          for (int i = 0; i < measurements.length; i += 2)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              for (final item in measurements.skip(i).take(2))
                Expanded(
                    child: Card(
                        margin: const EdgeInsets.fromLTRB(2, 6, 2, 2),
                        child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(children: [
                                    Icon(item.$4,
                                        size: 18, color: FieldColors.water),
                                    const SizedBox(width: 5),
                                    Expanded(
                                        child: Text(item.$1,
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w600,
                                                fontSize: 12)))
                                  ]),
                                  const SizedBox(height: 8),
                                  FittedBox(
                                      fit: BoxFit.scaleDown,
                                      alignment: Alignment.centerLeft,
                                      child: Text(metric(item.$2, item.$3),
                                          maxLines: 1,
                                          style: const TextStyle(
                                              fontFeatures: [
                                                FontFeature.tabularFigures()
                                              ],
                                              fontSize: 20,
                                              fontWeight: FontWeight.w800))),
                                  if (reading![item.$2] is! num)
                                    const Text('No reading',
                                        style: TextStyle(
                                            fontSize: 11,
                                            color: FieldColors.muted))
                                ]))))
            ])
        ]
      ]);
    }
    return Card(
        color: Colors.white,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
            onTap: onTap,
            child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const CircleAvatar(
                                backgroundColor: FieldColors.mint,
                                foregroundColor: FieldColors.forest,
                                child: Icon(Icons.sensors)),
                            const SizedBox(width: 12),
                            Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                  Text('${device['name'] ?? 'Chamber'}',
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium),
                                  Text(
                                      '${device['serial_number'] ?? 'Serial unavailable'}',
                                      style: const TextStyle(
                                          color: FieldColors.muted,
                                          fontSize: 12)),
                                ])),
                            const Icon(Icons.chevron_right,
                                color: FieldColors.muted),
                          ]),
                      const SizedBox(height: 14),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        FieldTag(status,
                            color: online || demo
                                ? FieldColors.forest
                                : FieldColors.amber),
                        if (reading != null)
                          FieldTag(readingLabel,
                              color:
                                  fresh ? FieldColors.water : FieldColors.amber)
                      ]),
                      const SizedBox(height: 16),
                      if (reading == null)
                        Text(
                            sourceUnavailable
                                ? 'Sensor service unavailable. Retry to check conditions.'
                                : 'Waiting for the first sensor reading.',
                            style: const TextStyle(color: FieldColors.muted))
                      else ...[
                        Wrap(spacing: 24, runSpacing: 14, children: [
                          _Measurement(
                              'Air temperature',
                              metric('temperature_c', '°C'),
                              Icons.thermostat_outlined),
                          _Measurement(
                              'Humidity',
                              metric('humidity_percent', '%'),
                              Icons.water_drop_outlined),
                        ]),
                        if (fresh || trays.isNotEmpty)
                          const SizedBox(height: 12),
                        if (fresh && !off)
                          ..._level(
                              'Clean water',
                              reading?['water_level_percent'],
                              FieldColors.water),
                        if (trays.isNotEmpty)
                          for (final pos in [3, 2, 1]) _tray(pos, now),
                        if (fresh && !off)
                          ..._level(
                              'Used water',
                              reading?['wastewater_level_percent'],
                              FieldColors.muted),
                        const SizedBox(height: 12),
                        Text(
                            'Measured ${readingAge(reading!['recorded_at'], now)} · ${fresh ? 'Machine source' : 'Check chamber before acting'}',
                            style: const TextStyle(
                                fontSize: 12, color: FieldColors.muted)),
                      ],
                    ]))));
  }

  List<Widget> _level(String label, dynamic percent, Color color) {
    if (percent is! num || !percent.isFinite || percent < 0 || percent > 100) {
      return [];
    }
    return [
      Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(children: [
            Icon(Icons.water_drop_outlined, size: 17, color: color),
            const SizedBox(width: 5),
            Expanded(
                child: Text(label,
                    style: const TextStyle(
                        fontSize: 12, fontWeight: FontWeight.w600))),
            Expanded(
                child: LinearProgressIndicator(
                    value: percent / 100,
                    color: color,
                    borderRadius: BorderRadius.circular(8))),
            const SizedBox(width: 9),
            Text('${percent.round()}%',
                style:
                    const TextStyle(fontSize: 13, fontWeight: FontWeight.w700))
          ]))
    ];
  }

  Widget _tray(int position, DateTime now) {
    final row = trays[position];
    final start = DateTime.tryParse('${row?['started_at']}');
    final end = DateTime.tryParse('${row?['target_harvest_at']}');
    final ready = ['ready', 'ready_to_harvest'].contains(row?['stage']);
    final day = start == null || start.isAfter(now)
        ? null
        : now.difference(start).inDays + 1;
    final fraction = ready
        ? 1.0
        : start != null && end != null && end.difference(start).inSeconds > 0
            ? (now.difference(start).inSeconds /
                    end.difference(start).inSeconds)
                .clamp(0.0, 1.0)
            : 0.0;
    return Container(
        margin: const EdgeInsets.symmetric(vertical: 3),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
        decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(13),
            border: Border.all(color: const Color(0xffdce5df))),
        child: Row(children: [
          Text('Tray $position',
              style:
                  const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
          const SizedBox(width: 10),
          Expanded(
              child: LinearProgressIndicator(
                  value: fraction,
                  color: ready ? Colors.orange : FieldColors.forest,
                  borderRadius: BorderRadius.circular(6))),
          const SizedBox(width: 10),
          Flexible(
              child: Text(
                  row == null
                      ? 'Empty'
                      : ready
                          ? 'Ready'
                          : day == null
                              ? 'Active'
                              : 'Day $day',
                  style: const TextStyle(
                      fontSize: 12, fontWeight: FontWeight.w600)))
        ]));
  }
}

class _Measurement extends StatelessWidget {
  const _Measurement(this.label, this.value, this.icon);
  final String label, value;
  final IconData icon;
  @override
  Widget build(BuildContext context) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 17, color: FieldColors.water),
          const SizedBox(width: 4),
          Flexible(
              child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(value,
                      maxLines: 1,
                      style: Theme.of(context).textTheme.titleLarge)))
        ]),
        Text(label,
            style: const TextStyle(fontSize: 12, color: FieldColors.muted)),
      ]);
}

/// Five accessible, 48-pixel star targets with a single selected rating.
class FieldStars extends StatelessWidget {
  /// Creates the mobile assessment rating control.
  const FieldStars({super.key, required this.value, required this.onChanged});

  /// Selected one-to-five rating; zero means not selected.
  final int value;

  /// Disabled while saving or when read-only.
  final ValueChanged<int>? onChanged;
  @override
  Widget build(BuildContext context) => Wrap(children: [
        for (var star = 1; star <= 5; star++)
          Semantics(
              selected: value == star,
              child: IconButton(
                tooltip: 'Rate $star out of 5',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                onPressed: onChanged == null ? null : () => onChanged!(star),
                color: FieldColors.amber,
                icon: Icon(
                    star <= value
                        ? Icons.star_rounded
                        : Icons.star_outline_rounded,
                    size: 30),
              )),
      ]);
}

/// Shared production theme, also used by phone-layout verification.
ThemeData fieldTheme() {
  const primary = FieldColors.forest;
  final scheme = ColorScheme.fromSeed(
    seedColor: primary,
    brightness: Brightness.light,
    surface: FieldColors.canvas,
  ).copyWith(
    primary: primary,
    onPrimary: Colors.white,
    secondary: FieldColors.water,
    error: FieldColors.danger,
    onSurface: FieldColors.ink,
    onSurfaceVariant: FieldColors.muted,
    outline: const Color(0xFFCBD8CF),
    surfaceContainerLow: Colors.white,
  );
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'Figtree',
    colorScheme: scheme,
    scaffoldBackgroundColor: FieldColors.canvas,
    textTheme: const TextTheme(
      headlineMedium: TextStyle(
          fontFamily: 'Fraunces',
          fontSize: 30,
          height: 1.15,
          fontWeight: FontWeight.w700),
      titleLarge: TextStyle(
          fontFamily: 'Fraunces',
          fontSize: 22,
          height: 1.2,
          fontWeight: FontWeight.w700),
      titleMedium:
          TextStyle(fontSize: 16, height: 1.3, fontWeight: FontWeight.w700),
      bodyLarge: TextStyle(fontSize: 16, height: 1.5),
      bodyMedium: TextStyle(fontSize: 14, height: 1.5),
      labelLarge: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: Colors.white,
      margin: const EdgeInsets.symmetric(vertical: 6),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(24),
        side: const BorderSide(color: Color(0xFFDCE5DF)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
      enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: Color(0xffdce5df))),
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(64, 48),
        shape: const StadiumBorder(),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(64, 48),
        shape: const StadiumBorder(),
      ),
    ),
    navigationBarTheme: const NavigationBarThemeData(
      height: 72,
      backgroundColor: Colors.white,
      indicatorColor: FieldColors.mint,
      elevation: 0,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: FieldColors.canvas,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      elevation: 0,
      scrolledUnderElevation: 0,
    ),
  );
}

/// Floating navigation shared by buyers and staff.
class FieldNav extends StatelessWidget {
  /// Creates a labelled, accessible tab strip.
  const FieldNav(
      {super.key,
      required this.items,
      required this.index,
      required this.onPick,
      this.badge = 0});

  /// Label and icon pairs ordered by role.
  final List<(String, IconData)> items;

  /// Current tab.
  final int index;

  /// Number of notices on Home.
  final int badge;

  /// Changes tabs without pushing duplicate routes.
  final ValueChanged<int> onPick;
  @override
  Widget build(BuildContext context) => SafeArea(
      top: false,
      child: Container(
          margin: const EdgeInsets.fromLTRB(12, 6, 12, 12),
          padding: const EdgeInsets.all(6),
          decoration: BoxDecoration(
              color: FieldColors.ink,
              borderRadius: BorderRadius.circular(26),
              boxShadow: const [
                BoxShadow(
                    color: Color(0x30081b14),
                    offset: Offset(0, 7),
                    blurRadius: 18)
              ]),
          child: Row(children: [
            for (int i = 0; i < items.length; i++)
              Expanded(
                  child: Semantics(
                      button: true,
                      selected: index == i,
                      child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: () => onPick(i),
                          child: AnimatedContainer(
                              duration: Duration(
                                  milliseconds:
                                      MediaQuery.disableAnimationsOf(context)
                                          ? 0
                                          : 180),
                              padding: const EdgeInsets.symmetric(
                                  vertical: 7, horizontal: 3),
                              decoration: BoxDecoration(
                                  color: index == i
                                      ? FieldColors.lime
                                      : Colors.transparent,
                                  borderRadius: BorderRadius.circular(20)),
                              child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Badge(
                                        isLabelVisible: i == 0 && badge > 0,
                                        label: Text('$badge'),
                                        child: Icon(items[i].$2,
                                            size: 21,
                                            color: index == i
                                                ? FieldColors.ink
                                                : Colors.white)),
                                    const SizedBox(height: 3),
                                    Text(items[i].$1,
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: index == i
                                                ? FieldColors.ink
                                                : Colors.white))
                                  ])))))
          ])));
}
