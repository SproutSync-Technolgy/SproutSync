part of '../../app/field_app.dart';

extension _Account on _WorkState {
  Future<void> inbox() async {
    await _go(context, _Inbox(repo));
    if (mounted) await refresh(silent: true);
  }

  Future<void> editProfile() async {
    var phone = _value(user.data['phone'], '');
    var org = _value(user.data['organization'], '');
    await _sheet(
      context,
      'Edit contact details',
      (_) => [
        _input('Organization', (v) => org = v, initial: org, length: 160),
        if (user.data['phone_verified'] != true)
          _input('Mobile', (v) => phone = v, initial: phone, length: 40)
        else
          _hint('Change a verified number through the web portal.'),
      ],
      () async {
        final updated = await widget.api.send(
          'profile',
          method: 'PATCH',
          body: {'organization': org, 'phone': phone},
        );
        change(() => user = _Staff({...user.data, ...updated}));
      },
    );
  }

  Future<void> preferences(String field, bool value) async {
    if (busy) return;
    change(() => busy = true);
    try {
      final result = await widget.api.send(
        'preferences',
        method: 'PUT',
        body: {...user.data['preferences'], field: value},
      );
      change(() => user = _Staff({...user.data, 'preferences': result}));
      await refresh(silent: true);
    } catch (e) {
      notify(_error(e));
    } finally {
      change(() => busy = false);
    }
  }

  Future<void> resetPassword() async {
    if (!await _confirm(
      context,
      'Reset password?',
      'Send recovery instructions to your verified email address.',
      'Send instructions',
    )) {
      return;
    }
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(
        user.data['email'],
        redirectTo: authCallbackUrl(),
      );
      notify('Check your email for recovery instructions.');
    } catch (_) {
      notify('Could not send instructions. Try again later.');
    }
  }

  List<Widget> account() {
    final p = user.data;
    final scores = data.checks.where((r) => r.rated).toList();
    final avg = scores.isEmpty
        ? null
        : scores.fold<double>(0, (n, r) => n + (r.raw['rating'] as num)) /
              scores.length;
    final since = _time(p['created_at']);
    return [
      Card(
        clipBehavior: Clip.antiAlias,
        child: Column(
          children: [
            ColoredBox(
              color: FieldColors.ink,
              child: CustomPaint(
                painter: const GrainPainter(),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 20, 8, 20),
                  child: Row(
                    children: [
                      CircleAvatar(
                        backgroundColor: FieldColors.lime,
                        radius: 24,
                        child: Text(user.initials, style: _bold),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              user.grower
                                  ? 'GROWER · OPERATOR'
                                  : 'QUALITY CHECKER · EVALUATOR',
                              style: const TextStyle(
                                color: FieldColors.lime,
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                letterSpacing: .5,
                              ),
                            ),
                            Text(
                              user.name,
                              style: _bold.copyWith(color: Colors.white),
                            ),
                            Text(
                              _value(p['organization'], 'Independent'),
                              style: const TextStyle(
                                color: FieldColors.pale,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        onPressed: editProfile,
                        tooltip: 'Edit contact details',
                        icon: const Icon(
                          Icons.edit_outlined,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Wrap(
                alignment: WrapAlignment.spaceAround,
                spacing: 20,
                runSpacing: 6,
                children: [
                  _field('ID', user.id, code: true),
                  _field('City', p['city']),
                  _field(
                    'Since',
                    since == null ? null : '${since.month}/${since.year}',
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      _section('Contact information'),
      _card([
        _field(
          p['email_verified'] == true ? 'Email · verified' : 'Email',
          p['email'],
        ),
        const Divider(),
        _field(
          p['phone_verified'] == true ? 'Mobile · verified' : 'Mobile',
          _value(p['phone'], 'Add mobile number'),
        ),
        _field('Organization', p['organization']),
      ]),
      Card(
        child: InkWell(
          onTap: () => _go(
            context,
            Scaffold(
              appBar: AppBar(title: const Text('Quality ratings')),
              body: ListView(
                padding: _pad,
                children: [
                  if (scores.isEmpty) _hint('No ratings yet.'),
                  for (final r in scores.reversed) checkTile(r),
                ],
              ),
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                _ring(
                  avg == null ? null : avg / 5,
                  avg?.toStringAsFixed(1) ?? '—',
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        user.grower
                            ? 'YOUR QUALITY RATING'
                            : "RATINGS YOU’VE GIVEN",
                        style: _small,
                      ),
                      Text('${scores.length} rated', style: _bold),
                      const Text('Average out of 5', style: _small),
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right),
              ],
            ),
          ),
        ),
      ),
      _section(user.grower ? 'Chamber registration' : 'Credential'),
      _card([
        if (user.grower) ...[
          if (data.devices.isEmpty) const Text('No chamber assigned'),
          for (final d in data.devices)
            _field(d.name, d.raw['serial_number'], code: true),
        ] else
          _field('Accreditation / ID', p['credential'], code: true),
        _field('Access', 'Approved by administrator'),
      ]),
      _section('Notifications'),
      _card([
        for (final item in [
          ('alerts_enabled', 'Alerts in the app'),
          ('harvest_enabled', 'Harvest reminders'),
        ])
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(item.$2),
            value: p['preferences']?[item.$1] ?? true,
            onChanged: busy ? null : (v) => preferences(item.$1, v),
          ),
        _link(
          'Inbox',
          Icons.mail_outline,
          inbox,
          desc: '${data.data["unread_count"] ?? 0} unread',
        ),
      ]),
      _section('Account & security'),
      _card([
        _link('Edit contact details', Icons.person_outline, editProfile),
        _link('Reset password', Icons.lock_outline, resetPassword),
        _link(
          'Help & app details',
          Icons.help_outline,
          () => showDialog<void>(
            useRootNavigator: false,
            context: context,
            builder: (c) => AlertDialog(
              scrollable: true,
              title: const Text('SproutSync · $appVersion'),
              content: const Text(
                'Internet access is required. Pull down to refresh. Ask your administrator to manage equipment or account access. For help, open support on the web portal.',
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(c),
                  child: const Text('Close'),
                ),
              ],
            ),
          ),
        ),
      ]),
      _hint(
        'Auto sign-out · After 15 minutes of inactivity',
        icon: Icons.timer_outlined,
      ),
      OutlinedButton.icon(
        onPressed: () async {
          if (await _confirm(
                context,
                'Sign out of SproutSync?',
                'This closes your workspace on this device.',
                'Sign out',
              ) &&
              mounted) {
            widget.onExit();
          }
        },
        icon: const Icon(Icons.logout),
        label: const Text('Sign out'),
      ),
    ];
  }
}

class _Inbox extends StatefulWidget {
  const _Inbox(this.repo);
  final _StaffRepository repo;
  @override
  State<_Inbox> createState() => _InboxState();
}

class _InboxState extends State<_Inbox> {
  late Future<Json> items = widget.repo.api.send('notifications');
  bool unread = false;
  Future<void> read([String? id]) async {
    try {
      await widget.repo.post(
        'notifications/read',
        id == null
            ? {'mark_all': true}
            : {
                'ids': [id],
              },
      );
      if (mounted) {
        setState(() {
          items = widget.repo.api.send('notifications');
        });
      }
    } catch (e) {
      if (mounted) _message(context, _error(e));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Inbox')),
    body: FutureBuilder<Json>(
      future: items,
      builder: (c, s) {
        if (s.hasError) {
          return _hint(
            _error(s.error!),
            warn: true,
            action: TextButton(
              onPressed: () => setState(() {
                items = widget.repo.api.send('notifications');
              }),
              child: const Text('Retry'),
            ),
          );
        }
        if (!s.hasData) return _busy();
        final list = _rows(
          s.data!['items'],
        ).where((r) => !unread || r['read'] != true);
        return ListView(
          padding: _pad,
          children: [
            _pillTabs(
              ['All', 'Unread'],
              unread ? 1 : 0,
              (v) => setState(() => unread = v == 1),
            ),
            TextButton(onPressed: read, child: const Text('Mark all read')),
            if (list.isEmpty) _hint('Your inbox is clear.'),
            for (final n in list)
              Card(
                child: ListTile(
                  title: Text(_value(n['title'])),
                  subtitle: Text('${n["body"]}\n${_date(n["at"])}'),
                  trailing: n['read'] == true
                      ? null
                      : const Icon(Icons.mark_email_unread_outlined),
                  onTap: n['read'] == true ? null : () => read(n['id']),
                ),
              ),
          ],
        );
      },
    ),
  );
}
