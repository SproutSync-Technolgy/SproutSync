part of '../../app/field_app.dart';

class _Report extends StatefulWidget {
  const _Report(this.store, this.repo);
  final _Store store;
  final _BuyerRepository repo;
  @override
  State<_Report> createState() => _ReportState();
}

class _ReportState extends State<_Report> {
  String? reason, receipt, error;
  bool accurate = false, busy = false;
  String details = '';
  Future<void> submit() async {
    if (busy ||
        !await _confirm(
          context,
          'Submit report?',
          'Send this report about ${widget.store.name} for private administrator review?',
          'Submit',
        ) ||
        !mounted) {
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = await widget.repo.report(
        widget.store.id,
        reason!,
        details.trim(),
      );
      if (mounted) setState(() => receipt = result['report_code']);
    } catch (e) {
      if (mounted) setState(() => error = _error(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Report listing')),
    body: ListView(
      padding: _pad,
      children: [
        if (receipt != null) ...[
          _hint('Report received. Keep this reference for follow-up.'),
          SelectableText(receipt!, style: _mono),
          _gap,
          FilledButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Done'),
          ),
        ] else ...[
          Text(widget.store.name, style: _title),
          _gap,
          RadioGroup<String>(
            groupValue: reason,
            onChanged: (v) => setState(() => reason = v),
            child: Column(
              children: [
                for (final r in [
                  'Incorrect price or stock',
                  'Unreachable contact',
                  'Pickup / location issue',
                  'Food safety concern',
                  'Other',
                ])
                  RadioListTile<String>(
                    value: r,
                    title: Text(r),
                    contentPadding: EdgeInsets.zero,
                  ),
              ],
            ),
          ),
          TextField(
            maxLength: 500,
            minLines: 3,
            maxLines: 6,
            onChanged: (s) => setState(() => details = s),
            decoration: const InputDecoration(
              labelText: 'What happened?',
              helperText: 'At least 15 characters',
            ),
          ),
          CheckboxListTile(
            value: accurate,
            onChanged: (v) => setState(() => accurate = v!),
            title: const Text('I confirm these details are accurate.'),
          ),
          if (error != null) _hint(error!, warn: true),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: FieldColors.danger),
            onPressed:
                !busy &&
                    reason != null &&
                    accurate &&
                    details.trim().length >= 15
                ? submit
                : null,
            child: Text(busy ? 'Submitting…' : 'Submit report'),
          ),
        ],
      ],
    ),
  );
}
