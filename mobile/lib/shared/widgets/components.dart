part of '../../app/field_app.dart';

const _title = TextStyle(
  fontFamily: 'Fraunces',
  fontWeight: FontWeight.w600,
  fontSize: 23,
  height: 1.14,
);
const _bold = TextStyle(fontWeight: FontWeight.w700, fontSize: 16);
const _small = TextStyle(color: FieldColors.muted, fontSize: 13, height: 1.4);
const _mono = TextStyle(
  fontFamily: 'JetBrainsMono',
  fontWeight: FontWeight.w600,
  fontSize: 14,
  fontFeatures: [FontFeature.tabularFigures()],
);
const _gap = SizedBox(height: 12);
const _pad = EdgeInsets.fromLTRB(16, 12, 16, 32);
Duration _speed(BuildContext c) =>
    Duration(milliseconds: MediaQuery.disableAnimationsOf(c) ? 0 : 180);
Widget _card(List<Widget> children, {Color? color}) => Card(
  color: color,
  clipBehavior: Clip.antiAlias,
  child: Padding(
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
  ),
);
Widget _section(String title, {Widget? trailing}) => Padding(
  padding: const EdgeInsets.only(top: 16, bottom: 6),
  child: Wrap(
    alignment: WrapAlignment.spaceBetween,
    crossAxisAlignment: WrapCrossAlignment.center,
    spacing: 8,
    children: [
      Text(title, style: _bold),
      ?trailing,
    ],
  ),
);
Widget _tag(String label, {bool warning = false, bool danger = false}) => Align(
  alignment: Alignment.centerLeft,
  child: Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(
      color: danger
          ? FieldColors.blush
          : warning
          ? FieldColors.sand
          : FieldColors.mint,
      borderRadius: BorderRadius.circular(30),
    ),
    child: Text(
      label,
      style: TextStyle(
        color: danger
            ? FieldColors.danger
            : warning
            ? FieldColors.amber
            : FieldColors.forest,
        fontSize: 12,
        fontWeight: FontWeight.w800,
      ),
    ),
  ),
);
Widget _hint(
  String message, {
  IconData icon = Icons.info_outline,
  bool warn = false,
  Widget? action,
}) => _card([
  Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Icon(icon, color: warn ? FieldColors.amber : FieldColors.forest),
      const SizedBox(width: 12),
      Expanded(
        child: Text(
          message,
          style: const TextStyle(fontSize: 14, height: 1.42),
        ),
      ),
    ],
  ),
  ?action,
], color: warn ? FieldColors.sand : FieldColors.subtle);
Widget _field(String label, dynamic value, {bool code = false}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 6),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: _small),
      SelectableText(_value(value), style: code ? _mono : _bold),
    ],
  ),
);
Widget _grid(List<Widget> items) => LayoutBuilder(
  builder: (c, box) {
    final two =
        box.maxWidth >= 270 && MediaQuery.textScalerOf(c).scale(15) < 21;
    return Wrap(
      spacing: 10,
      runSpacing: 4,
      children: [
        for (final item in items)
          SizedBox(
            width: two ? (box.maxWidth - 10) / 2 : box.maxWidth,
            child: item,
          ),
      ],
    );
  },
);
Widget _pillTabs(
  List<String> labels,
  int selected,
  ValueChanged<int> change, {
  bool dark = false,
}) => LayoutBuilder(
  builder: (c, box) {
    final vertical =
        MediaQuery.textScalerOf(c).scale(13) *
            labels.reduce((a, b) => a.length > b.length ? a : b).length *
            labels.length *
            .54 >
        box.maxWidth;
    final slots = [
      for (final (i, label) in labels.indexed)
        Semantics(
          selected: i == selected,
          button: true,
          child: GestureDetector(
            onTap: () => change(i),
            child: AnimatedContainer(
              duration: _speed(c),
              constraints: const BoxConstraints(minHeight: 48),
              padding: const EdgeInsets.all(6),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: i == selected
                    ? (dark ? FieldColors.lime : Colors.white)
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(28),
              ),
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: dark && i != selected ? Colors.white : FieldColors.ink,
                ),
              ),
            ),
          ),
        ),
    ];
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: dark ? Colors.white12 : FieldColors.track,
        borderRadius: BorderRadius.circular(28),
      ),
      child: vertical
          ? Column(children: slots)
          : Row(children: [for (final slot in slots) Expanded(child: slot)]),
    );
  },
);
Widget _pills(List<String> labels, String value, ValueChanged<String> change) =>
    Wrap(
      spacing: 6,
      children: [
        for (final label in labels)
          ChoiceChip(
            selectedColor: FieldColors.ink,
            checkmarkColor: Colors.white,
            side: const BorderSide(color: FieldColors.border),
            shape: const StadiumBorder(),
            labelStyle: TextStyle(
              fontWeight: FontWeight.w700,
              color: label == value ? Colors.white : FieldColors.ink,
            ),
            label: Text(label),
            selected: label == value,
            onSelected: (_) => change(label),
          ),
      ],
    );
Widget _hero(
  String title,
  List<Widget> items, {
  String? kicker,
  Widget? actions,
}) => AnnotatedRegion<SystemUiOverlayStyle>(
  value: SystemUiOverlayStyle.light.copyWith(
    statusBarColor: Colors.transparent,
  ),
  child: ClipRRect(
    borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
    child: ColoredBox(
      color: FieldColors.ink,
      child: CustomPaint(
        painter: const GrainPainter(),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 15, 18, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (kicker != null)
                  Text(
                    kicker,
                    style: const TextStyle(
                      color: FieldColors.lime,
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        title,
                        style: _title.copyWith(
                          fontSize: 26,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    ?actions,
                  ],
                ),
                if (items.isNotEmpty) _gap,
                ...items,
              ],
            ),
          ),
        ),
      ),
    ),
  ),
);
Widget _bar(Widget child) => SafeArea(
  top: false,
  minimum: const EdgeInsets.fromLTRB(14, 8, 14, 12),
  child: child,
);
Widget _nav(
  BuildContext c,
  List<(String, IconData)> tabs,
  int current,
  ValueChanged<int> select, {
  bool unread = false,
}) => SafeArea(
  top: false,
  minimum: const EdgeInsets.fromLTRB(12, 6, 12, 10),
  child: Container(
    padding: const EdgeInsets.all(6),
    decoration: BoxDecoration(
      color: FieldColors.ink,
      borderRadius: BorderRadius.circular(26),
      boxShadow: [
        BoxShadow(
          blurRadius: 20,
          offset: const Offset(0, 7),
          color: FieldColors.deep.withValues(alpha: .26),
        ),
      ],
    ),
    child: Row(
      children: [
        for (final (i, t) in tabs.indexed)
          Expanded(
            child: Semantics(
              button: true,
              selected: i == current,
              label: t.$1 + (i == 0 && unread ? ', unread notifications' : ''),
              excludeSemantics: true,
              child: InkWell(
                borderRadius: BorderRadius.circular(20),
                onTap: () {
                  if (i != current) {
                    HapticFeedback.selectionClick();
                    select(i);
                  }
                },
                child: AnimatedContainer(
                  duration: _speed(c),
                  constraints: const BoxConstraints(minHeight: 54),
                  padding: const EdgeInsets.symmetric(
                    vertical: 7,
                    horizontal: 2,
                  ),
                  decoration: BoxDecoration(
                    color: current == i ? FieldColors.lime : Colors.transparent,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Badge(
                        isLabelVisible: i == 0 && unread,
                        smallSize: 8,
                        backgroundColor: FieldColors.danger,
                        child: Icon(
                          t.$2,
                          size: 22,
                          color: current == i
                              ? FieldColors.ink
                              : FieldColors.pale,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        t.$1,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 11,
                          height: 1.15,
                          fontWeight: FontWeight.w700,
                          color: current == i
                              ? FieldColors.ink
                              : FieldColors.pale,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  ),
);
Future<bool> _confirm(
  BuildContext c,
  String title,
  String details,
  String action,
) async =>
    await showDialog<bool>(
      useRootNavigator: false,
      context: c,
      builder: (ctx) => AlertDialog(
        scrollable: true,
        title: Text(title),
        content: Text(details),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(action),
          ),
        ],
      ),
    ) ??
    false;
void _message(BuildContext c, String s) {
  ScaffoldMessenger.of(c)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(s)));
}

Future<T?> _go<T>(BuildContext c, Widget child) =>
    Navigator.push<T>(c, MaterialPageRoute(builder: (_) => child));
String _error(Object e) =>
    e is ApiFailure ? e.message : 'Could not load this information. Try again.';
Widget _busy() => const Center(
  child: Padding(
    padding: EdgeInsets.all(32),
    child: CircularProgressIndicator(semanticsLabel: 'Loading'),
  ),
);
Widget _link(String title, IconData icon, VoidCallback tap, {String? desc}) =>
    ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
      leading: Icon(icon, color: FieldColors.forest),
      title: Text(title, style: _bold),
      subtitle: desc == null ? null : Text(desc),
      trailing: const Icon(Icons.chevron_right),
      onTap: tap,
    );
const _photos = {
  'market': 'market-handoff.jpg',
  'harvest': 'sprouts-harvest-bowl.jpg',
  'packed': 'product-packed-sprouts.jpg',
  'early': 'sprouts-early-day1.jpg',
  'growing': 'sprouts-growing-day3.jpg',
};
Widget _photo(String? key, {double height = 180}) => Image.asset(
  'assets/${_photos[key] ?? _photos["harvest"]}',
  width: double.infinity,
  height: height,
  fit: BoxFit.cover,
  cacheWidth: 720,
  excludeFromSemantics: true,
);
Widget _ring(double? value, String center, {bool dark = false}) =>
    SizedBox.square(
      dimension: 78,
      child: Stack(
        alignment: Alignment.center,
        children: [
          SizedBox.square(
            dimension: 68,
            child: CircularProgressIndicator(
              value: (value ?? 0).clamp(0, 1),
              backgroundColor: dark ? Colors.white24 : FieldColors.track,
              color: dark ? FieldColors.lime : FieldColors.amber,
              strokeWidth: 6,
            ),
          ),
          SizedBox(
            width: 53,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                center,
                style: _mono.copyWith(
                  color: dark ? Colors.white : FieldColors.ink,
                ),
              ),
            ),
          ),
        ],
      ),
    );
