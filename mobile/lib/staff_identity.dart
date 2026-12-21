import 'package:flutter/material.dart';
import 'field_data.dart';
import 'field_widgets.dart';

/// Identity, verification and quality history for the signed-in staff member.
class StaffIdentity extends StatelessWidget {
  /// Uses only account and workflow records visible to this session.
  const StaffIdentity(
      {super.key,
      required this.profile,
      required this.initials,
      required this.applications,
      required this.ratings,
      required this.onEdit,
      required this.onRatings,
      required this.pending,
      required this.available});

  /// The current database profile.
  final FieldRecord profile;

  /// Accessible fallback for the account avatar.
  final String initials;

  /// Applications are matched by both role and user ID.
  final List<FieldRecord> applications;

  /// Completed ratings belonging to this account.
  final List<FieldRecord> ratings;

  /// Opens the profile editor.
  final VoidCallback onEdit;

  /// Opens individual rating records.
  final VoidCallback onRatings;

  /// A cold workflow host has not returned yet.
  final bool pending;

  /// A current workflow snapshot is available.
  final bool available;

  @override
  Widget build(BuildContext context) {
    final evaluator = profile['role'] == 'evaluator';
    final own = applications.where((r) =>
        '${r['userId']}' == '${profile['id']}' && r['role'] == profile['role']);
    final application =
        own.where((r) => r['status'] == 'approved').firstOrNull ??
            own.firstOrNull;
    String value(dynamic input, [String fallback = 'Not provided']) {
      final text = input?.toString().trim() ?? '';
      return text.isEmpty ? fallback : text;
    }

    final missing = pending
        ? 'Loading…'
        : !available
            ? 'Unavailable'
            : 'Not on file';
    final org = value(profile['organization'], value(application?['org'], ''));
    final phone = value(
        profile['phone'], value(profile['phone_e164'], 'Add mobile number'));
    final since = DateTime.tryParse(
        '${profile['created_at'] ?? application?['submittedAt']}');
    final scores = ratings
        .map((r) => r['rating'])
        .whereType<num>()
        .where((v) => v >= 1 && v <= 5)
        .toList();
    final average =
        scores.isEmpty ? null : scores.reduce((a, b) => a + b) / scores.length;
    final status = switch (application?['status']) {
      'approved' => 'Approved by administrator',
      'pending' => 'Pending review',
      'rejected' => 'Application declined',
      _ => pending || !available
          ? missing
          : profile['is_active'] == true
              ? 'Active account'
              : 'No application on file'
    };
    Widget fact(String label, String text) => Expanded(
            child: Column(children: [
          Text(label,
              style: const TextStyle(
                  fontSize: 10,
                  letterSpacing: .6,
                  fontWeight: FontWeight.w600,
                  color: FieldColors.muted)),
          const SizedBox(height: 4),
          Text(text,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700))
        ]));
    Widget line(String label, String text,
        {bool verified = false, VoidCallback? edit}) {
      final wideText = MediaQuery.textScalerOf(context).scale(13) > 17 ||
          MediaQuery.sizeOf(context).width < 348 ||
          text.length > 31;
      final name = Text(label,
          style: const TextStyle(color: FieldColors.muted, fontSize: 13));
      final content = Text(text,
          textAlign: wideText ? TextAlign.start : TextAlign.end,
          style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: edit == null ? FieldColors.ink : FieldColors.forest));
      final row = Row(children: [
        Expanded(child: content),
        if (verified)
          const Padding(
              padding: EdgeInsets.only(left: 5),
              child: Icon(Icons.verified_outlined,
                  color: FieldColors.forest,
                  size: 16,
                  semanticLabel: 'Verified'))
      ]);
      return InkWell(
          onTap: edit,
          child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 13),
              child: wideText
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [name, const SizedBox(height: 4), row])
                  : Row(children: [
                      name,
                      const SizedBox(width: 12),
                      Expanded(child: row)
                    ])));
    }

    Widget block(String title, List<Widget> children) => Padding(
        padding: const EdgeInsets.only(top: 20),
        child:
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title,
              style:
                  const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 9),
          Card(
              margin: EdgeInsets.zero,
              child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(children: [
                    for (var i = 0; i < children.length; i++) ...[
                      if (i > 0) const Divider(height: 1),
                      children[i]
                    ]
                  ])))
        ]));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Card(
          clipBehavior: Clip.antiAlias,
          margin: EdgeInsets.zero,
          child: Column(children: [
            Container(
                padding: const EdgeInsets.fromLTRB(14, 18, 6, 18),
                color: FieldColors.ink,
                child: Row(children: [
                  CircleAvatar(
                      radius: 25,
                      backgroundColor: FieldColors.lime,
                      foregroundColor: FieldColors.ink,
                      child: Text(initials,
                          style: const TextStyle(
                              fontSize: 17, fontWeight: FontWeight.w800))),
                  const SizedBox(width: 12),
                  Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                        Text(
                            evaluator
                                ? 'QUALITY CHECKER · EVALUATOR'
                                : 'GROWER · OPERATOR',
                            style: const TextStyle(
                                color: Color(0xff89edc9),
                                fontSize: 10,
                                fontWeight: FontWeight.w800,
                                letterSpacing: .3)),
                        const SizedBox(height: 4),
                        Text(
                            value(profile['display_name'],
                                value(profile['first_name'], 'My account')),
                            style: const TextStyle(
                                color: Colors.white,
                                fontSize: 18,
                                height: 1.15,
                                fontWeight: FontWeight.w800)),
                        if (org.isNotEmpty)
                          Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(org,
                                  style: const TextStyle(
                                      fontSize: 12, color: Colors.white))),
                      ])),
                  IconButton(
                      tooltip: 'Account details',
                      onPressed: onEdit,
                      icon: const CircleAvatar(
                          radius: 17,
                          backgroundColor: Colors.white12,
                          child: Icon(Icons.edit_outlined,
                              color: Colors.white, size: 16)))
                ])),
            Padding(
                padding:
                    const EdgeInsets.symmetric(vertical: 13, horizontal: 6),
                child: Row(children: [
                  fact('ID', '#${profile['id']}'),
                  fact('CITY', value(application?['city'], missing)),
                  fact(
                      'SINCE',
                      since == null
                          ? '—'
                          : MaterialLocalizations.of(context)
                              .formatShortMonthDay(since.toLocal()))
                ]))
          ])),
      block('Contact information', [
        line('Email', value(profile['email']),
            verified: profile['onboarding_email_verified_at'] != null),
        line('Mobile', phone,
            verified: profile['phone_verified_at'] != null,
            edit: phone == 'Add mobile number' ? onEdit : null),
        if (org.isEmpty) line('Organization', 'Add organization', edit: onEdit)
      ]),
      const SizedBox(height: 18),
      Card(
          margin: EdgeInsets.zero,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
              onTap: available ? onRatings : null,
              child: Padding(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 17),
                  child: Row(children: [
                    SizedBox.square(
                        dimension: 55,
                        child: Stack(alignment: Alignment.center, children: [
                          Positioned.fill(
                              child: CircularProgressIndicator(
                                  value: (average ?? 0) / 5,
                                  strokeCap: StrokeCap.round,
                                  strokeWidth: 5,
                                  backgroundColor: FieldColors.mint,
                                  color: const Color(0xffffb600))),
                          Text(average?.toStringAsFixed(1) ?? '—',
                              style: const TextStyle(
                                  fontWeight: FontWeight.w800, fontSize: 17)),
                        ])),
                    const SizedBox(width: 16),
                    Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                          Text(
                              evaluator
                                  ? 'RATINGS YOU’VE GIVEN'
                                  : 'YOUR QUALITY RATING',
                              style: const TextStyle(
                                  fontSize: 11,
                                  color: FieldColors.muted,
                                  fontWeight: FontWeight.w700)),
                          const SizedBox(height: 3),
                          Text(
                              scores.isEmpty
                                  ? (available ? 'No ratings yet' : missing)
                                  : '${scores.length} ${scores.length == 1 ? 'batch' : 'batches'} rated',
                              style: const TextStyle(
                                  fontWeight: FontWeight.w800, fontSize: 14)),
                          if (average != null)
                            const Text('Average score out of 5',
                                style: TextStyle(
                                    fontSize: 12, color: FieldColors.muted))
                        ])),
                    if (available)
                      const Icon(Icons.chevron_right, color: FieldColors.muted)
                  ])))),
      block(evaluator ? 'Credential' : 'Chamber registration', [
        line(evaluator ? 'Accreditation / ID' : 'Serial number',
            value(application?['proof'], missing)),
        line('Status', status)
      ])
    ]);
  }
}
