import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'entry_views.dart';
import 'field_widgets.dart';
import 'registration_api.dart';

/// Validate the proof shown in signup and review resubmission.
String? staffProofError(String role, String value) {
  if (role == 'operator') {
    return RegExp(r'^ESP32-SS-\d{4}-\d{3}$', caseSensitive: false)
            .hasMatch(value.trim())
        ? null
        : 'Use the serial on your controller, like ESP32-SS-2026-042.';
  }
  return value.trim().length >= 6 ? null : 'Enter at least 6 characters.';
}

/// Mirror the public staff password requirements without silently trimming.
String? passwordError(String value) {
  if (value != value.trim()) return 'Remove spaces at the start and end.';
  if (value.length < 8 ||
      value.length > 128 ||
      !RegExp('[A-Z]').hasMatch(value) ||
      !RegExp('[a-z]').hasMatch(value) ||
      !RegExp('[0-9]').hasMatch(value)) {
    return 'Use 8–128 characters with upper and lower case letters and a number.';
  }
  return null;
}

/// Registration stays signed out until verification and a separate login.
/// The user can move between details and review without retyping the form.
class StaffRegistration extends StatefulWidget {
  /// Starts with any role and email already chosen at sign-in.
  const StaffRegistration(
      {super.key,
      required this.onExit,
      this.initialRole,
      this.initialEmail = '',
      this.service});

  /// The selected role remains a request until admin review.
  final String? initialRole;

  /// Prefill the sign-in address.
  final String initialEmail;

  /// Return only the address and requested role, never credentials.
  final void Function(String email, String? role) onExit;

  /// Optional externally owned API for integration tests.
  final RegistrationApi? service;
  @override
  State<StaffRegistration> createState() => _RegistrationState();
}

enum _Step { account, details, review, verify, done }

class _RegistrationState extends State<StaffRegistration> {
  late final api = widget.service ?? RegistrationApi();
  late String? role = widget.initialRole;
  final fields = {
    for (final k in [
      'full_name',
      'email',
      'phone',
      'password',
      'repeat',
      'organization',
      'province',
      'city',
      'role_proof',
      'code'
    ])
      k: TextEditingController()
  };
  final form = GlobalKey<FormState>();
  final scroll = ScrollController();
  _Step step = _Step.account;
  String? error;
  bool busy = false, visible = false, expired = false, locked = false;
  final wait = ValueNotifier(0);
  Timer? tick;
  RegistrationChallenge? challenge;
  String value(String key) => fields[key]!.text.trim();
  bool get grower => role == 'operator';
  String get org => grower ? 'Farm name' : 'Institution';
  String get proof =>
      grower ? 'Controller serial' : 'Accreditation or faculty ID';

  @override
  void initState() {
    super.initState();
    fields['email']!.text = widget.initialEmail;
  }

  @override
  void dispose() {
    tick?.cancel();
    wait.dispose();
    if (widget.service == null) api.close();
    scroll.dispose();
    for (final field in fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  void countdown(int seconds, {bool block = false}) {
    tick?.cancel();
    locked = block && seconds > 0;
    wait.value = seconds;
    // Use a deadline so switching to SMS or email does not pause the timer.
    final until = DateTime.now().add(Duration(seconds: seconds));
    if (seconds <= 0) return;
    tick = Timer.periodic(const Duration(seconds: 1), (timer) {
      wait.value = (until.difference(DateTime.now()).inMilliseconds / 1000)
          .ceil()
          .clamp(0, (seconds - timer.tick).clamp(0, seconds));
      if (wait.value == 0) {
        timer.cancel();
        if (locked) setState(() => locked = false);
      }
    });
  }

  void go(_Step next) {
    FocusScope.of(context).unfocus();
    if (scroll.hasClients) scroll.jumpTo(0);
    setState(() {
      step = next;
      error = null;
      visible = false;
    });
  }

  void exit() => widget.onExit(value('email'), role);
  void back() {
    if (busy) return;
    switch (step) {
      case _Step.account:
      case _Step.done:
        exit();
      case _Step.details:
        go(_Step.account);
      case _Step.review:
        go(_Step.details);
      case _Step.verify:
        confirmLeave();
    }
  }

  Future<void> confirmLeave() async {
    final leave = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
                title: const Text('Leave verification?'),
                content: const Text(
                    'This code is linked to this session. If you leave now, you may need to register again.'),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Stay')),
                  TextButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Leave'))
                ]));
    if (mounted && leave == true) exit();
  }

  void advance() {
    if (busy || locked) return;
    if (step == _Step.done) {
      exit();
      return;
    }
    if (expired) {
      challenge = null;
      expired = false;
      fields['code']!.clear();
      countdown(0);
      go(_Step.account);
      return;
    }
    if (step == _Step.account && role == null) {
      setState(() => error = 'Choose your role to continue.');
      return;
    }
    if (!form.currentState!.validate()) return;
    if (step == _Step.account) {
      go(_Step.details);
      return;
    }
    if (step == _Step.details) {
      go(_Step.review);
      return;
    }
    send();
  }

  Future<void> send({bool resend = false}) async {
    if (busy || locked || expired || resend && wait.value > 0) return;
    FocusScope.of(context).unfocus();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      RegistrationChallenge? next;
      if (step == _Step.review) {
        next = await api.register({
          for (final k in [
            'full_name',
            'phone',
            'province',
            'city',
            'organization'
          ])
            k: value(k),
          'email': value('email').toLowerCase(),
          'password': fields['password']!.text,
          'requested_role': role!,
          'role_proof':
              grower ? value('role_proof').toUpperCase() : value('role_proof'),
        });
      } else if (resend) {
        next = await api.resend(challenge!);
      } else {
        await api.confirm(challenge!, value('code'));
      }
      if (!mounted) return;
      fields['repeat']!.clear();
      fields['password']!.clear();
      challenge = next;
      if (next == null || next.sent) fields['code']!.clear();
      countdown(next?.retryAfter ?? 0);
      go(next == null ? _Step.done : _Step.verify);
    } on RegistrationFailure catch (e) {
      if (!mounted) return;
      if (e.retryAfter > 0) countdown(e.retryAfter, block: true);
      setState(() {
        error = e.message;
        expired = e.expired;
      });
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget input(String key, String label,
      {String? hint,
      int min = 2,
      int max = 160,
      bool secret = false,
      TextInputType? keyboard,
      String? autofill,
      String? Function(String)? check}) {
    return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: TextFormField(
            key: ValueKey(key),
            controller: fields[key],
            enabled: !busy,
            keyboardType: keyboard,
            textCapitalization: keyboard == null && !secret
                ? TextCapitalization.words
                : TextCapitalization.none,
            autofillHints: autofill == null ? null : [autofill],
            textInputAction: const {'code', 'repeat', 'city'}.contains(key)
                ? TextInputAction.done
                : TextInputAction.next,
            onFieldSubmitted: const {'code', 'repeat', 'city'}.contains(key)
                ? (_) => advance()
                : null,
            maxLength: max,
            obscureText: secret && !visible,
            enableSuggestions: !secret,
            autocorrect: false,
            inputFormatters:
                key == 'code' ? [FilteringTextInputFormatter.digitsOnly] : null,
            decoration: InputDecoration(
                labelText: label,
                helperText: hint,
                helperMaxLines: 3,
                errorMaxLines: 3,
                counterText: '',
                suffixIcon: key == 'password'
                    ? IconButton(
                        tooltip: visible ? 'Hide password' : 'Show password',
                        onPressed: () => setState(() => visible = !visible),
                        icon: Icon(visible
                            ? Icons.visibility_off_outlined
                            : Icons.visibility_outlined))
                    : null),
            validator: (v) {
              final text = v ?? '';
              if (key == 'repeat' && text.isEmpty) {
                return 'Type your password again to confirm it.';
              }
              if (key == 'code' && text.length != 6) {
                return 'Enter all six digits of the verification code.';
              }
              if (text.trim().isEmpty) {
                return 'Enter your ${label.toLowerCase()}.';
              }
              if (text.trim().length < min) {
                return 'Enter at least $min characters.';
              }
              return check?.call(text);
            }));
  }

  Widget choose(String id, String title, String caption, IconData icon) {
    final active = role == id;
    return Padding(
        padding: const EdgeInsets.only(top: 10),
        child: Semantics(
            selected: active,
            button: true,
            child: Material(
                color: active ? FieldColors.ink : Colors.white,
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(22),
                    side: BorderSide(
                        color: active
                            ? FieldColors.ink
                            : const Color(0xffdce5df))),
                child: InkWell(
                    borderRadius: BorderRadius.circular(22),
                    onTap: () {
                      if (role == id) return;
                      fields['role_proof']!.clear();
                      fields['organization']!.clear();
                      setState(() {
                        role = id;
                        error = null;
                      });
                    },
                    child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Row(children: [
                          Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                  color: active
                                      ? FieldColors.lime
                                      : FieldColors.mint,
                                  borderRadius: BorderRadius.circular(15)),
                              child:
                                  Icon(icon, color: FieldColors.ink, size: 22)),
                          const SizedBox(width: 12),
                          Expanded(
                              child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                Text(title,
                                    style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w800,
                                        color: active
                                            ? Colors.white
                                            : FieldColors.ink)),
                                Text(caption,
                                    style: TextStyle(
                                        fontSize: 13,
                                        color: active
                                            ? const Color(0xffcee5d8)
                                            : FieldColors.muted))
                              ])),
                          const SizedBox(width: 6),
                          Icon(
                              active
                                  ? Icons.check_circle
                                  : Icons.radio_button_unchecked,
                              color:
                                  active ? FieldColors.lime : FieldColors.muted,
                              size: 20)
                        ]))))));
  }

  List<Widget> get account => [
        choose('operator', 'Grower', 'Manage trays and harvests',
            Icons.spa_outlined),
        choose('evaluator', 'Quality checker', 'Inspect and rate batches',
            Icons.assignment_turned_in_outlined),
        input('full_name', 'Full name', min: 3, autofill: AutofillHints.name),
        input('email', 'Email address',
            max: 320,
            keyboard: TextInputType.emailAddress,
            autofill: AutofillHints.email,
            check: (v) =>
                RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch(v.trim())
                    ? null
                    : 'Enter a valid email address.'),
        input('password', 'Password',
            secret: true,
            max: 128,
            autofill: AutofillHints.newPassword,
            hint:
                'At least 8 characters with upper and lower case letters and a number.',
            check: passwordError),
        input('repeat', 'Confirm password',
            secret: true,
            max: 128,
            check: (v) => v == fields['password']!.text
                ? null
                : 'Passwords do not match.'),
      ];

  List<Widget> get details => [
        input('organization', org, autofill: AutofillHints.organizationName),
        input('role_proof', proof,
            max: 240,
            keyboard: TextInputType.text,
            hint: grower
                ? 'Use the label on your controller. Example ESP32-SS-2026-042.'
                : 'Use the ID issued by your institution.',
            check: (v) => staffProofError(role!, v)),
        input('phone', 'Mobile number',
            keyboard: TextInputType.phone,
            max: 32,
            autofill: AutofillHints.telephoneNumber,
            hint: 'Philippines · 0917 123 4567',
            check: (v) => RegExp(r'^(?:\+?63|0)?9\d{9}$')
                    .hasMatch(v.replaceAll(RegExp(r'[\s()-]'), ''))
                ? null
                : 'Enter a Philippine mobile number.'),
        input('province', 'Province or region',
            max: 120, autofill: AutofillHints.addressState),
        input('city', 'City or municipality',
            max: 120, autofill: AutofillHints.addressCity),
      ];

  Widget reviewCard(String title, _Step target, List<String> items) => Card(
      child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 10, 16),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(
                  child: Text(title,
                      style: const TextStyle(fontWeight: FontWeight.w800))),
              TextButton(
                  onPressed: busy ? null : () => go(target),
                  child: const Text('Edit'))
            ]),
            for (final line in items)
              Text(line, style: const TextStyle(color: FieldColors.muted))
          ])));

  @override
  Widget build(BuildContext context) {
    final done = step == _Step.done, verify = step == _Step.verify;
    final title = [
      'Create account',
      grower ? 'Your farm' : 'Your institution',
      'Review your details',
      grower ? 'Check your phone' : 'Check your email',
      'Under review'
    ][step.index];
    final action = [
      'Continue',
      'Review details',
      grower ? 'Send SMS code' : 'Send email code',
      expired ? 'Start again' : 'Verify code',
      'Back to sign in'
    ][step.index];
    final caption = [
      'Choose the work you do. Buyers can browse without an account.',
      grower
          ? 'We’ll text a code to your mobile number.'
          : 'We’ll send a verification code to your email.',
      'Confirm your details before requesting a code.',
      challenge == null
          ? ''
          : 'Enter the six-digit code sent to ${challenge!.target}.',
      'Your ${grower ? "mobile number" : "email"} is verified. An administrator will check your ${grower ? "controller and farm" : "credentials"}. Sign in to check your status.',
    ][step.index];
    return PopScope(
        canPop: false,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) back();
        },
        child: Scaffold(
            body: SafeArea(
                child: Align(
                    alignment: Alignment.topCenter,
                    child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 480),
                        child: SingleChildScrollView(
                            controller: scroll,
                            keyboardDismissBehavior:
                                ScrollViewKeyboardDismissBehavior.onDrag,
                            padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
                            child: Form(
                                key: form,
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      if (!done)
                                        Row(children: [
                                          IconButton.filledTonal(
                                              style: IconButton.styleFrom(
                                                  backgroundColor:
                                                      Colors.white),
                                              tooltip: 'Back',
                                              onPressed: busy ? null : back,
                                              icon: const Icon(Icons.arrow_back,
                                                  size: 20)),
                                          const Spacer(),
                                          Text('STEP ${step.index + 1} OF 4',
                                              style: entryLabel),
                                        ]),
                                      if (!done)
                                        Padding(
                                            padding: const EdgeInsets.symmetric(
                                                vertical: 16),
                                            child: LinearProgressIndicator(
                                                value: (step.index + 1) / 4,
                                                backgroundColor:
                                                    const Color(0xffdce5df),
                                                borderRadius:
                                                    BorderRadius.circular(6))),
                                      if (done || verify)
                                        Container(
                                            padding: const EdgeInsets.symmetric(
                                                vertical: 24),
                                            margin: const EdgeInsets.only(
                                                bottom: 20, top: 12),
                                            decoration: BoxDecoration(
                                                color: FieldColors.ink,
                                                borderRadius:
                                                    BorderRadius.circular(26)),
                                            child: Icon(
                                                done
                                                    ? Icons.task_alt_rounded
                                                    : grower
                                                        ? Icons.sms_outlined
                                                        : Icons
                                                            .mark_email_read_outlined,
                                                color: FieldColors.lime,
                                                size: 46)),
                                      AnimatedSwitcher(
                                          duration: Duration(
                                              milliseconds: MediaQuery
                                                      .disableAnimationsOf(
                                                          context)
                                                  ? 0
                                                  : 180),
                                          child: Align(
                                              key: ValueKey(step),
                                              alignment: Alignment.centerLeft,
                                              child: Semantics(
                                                  header: true,
                                                  child: Text(title,
                                                      style: entryTitle)))),
                                      const SizedBox(height: 8),
                                      Text(caption,
                                          style: const TextStyle(
                                              color: FieldColors.muted)),
                                      const SizedBox(height: 10),
                                      if (step == _Step.account) ...account,
                                      if (step == _Step.details) ...details,
                                      if (step == _Step.review) ...[
                                        reviewCard(
                                            grower
                                                ? 'Grower'
                                                : 'Quality checker',
                                            _Step.account,
                                            [
                                              value('full_name'),
                                              value('email'),
                                              value('phone')
                                            ]),
                                        reviewCard(org, _Step.details, [
                                          value('organization'),
                                          value('role_proof'),
                                          '${value("city")}, ${value("province")}'
                                        ]),
                                        const SizedBox(height: 12),
                                        const Text(
                                            'An administrator reviews your request before workspace access is granted.'),
                                      ],
                                      if (verify && !expired) ...[
                                        input('code', 'Verification code',
                                            keyboard: TextInputType.number,
                                            autofill: AutofillHints.oneTimeCode,
                                            max: 6,
                                            min: 6,
                                            hint: challenge!.sent
                                                ? 'Use the newest code within ${(challenge!.expiresIn / 60).ceil()} minutes.'
                                                : 'No new code was sent. Use the last code or wait to resend.'),
                                        ValueListenableBuilder<int>(
                                            valueListenable: wait,
                                            builder: (context, n, _) =>
                                                TextButton(
                                                    onPressed: busy || n > 0
                                                        ? null
                                                        : () =>
                                                            send(resend: true),
                                                    child: Text(n > 0
                                                        ? 'Resend in ${n}s'
                                                        : 'Resend code')))
                                      ],
                                      if (error != null)
                                        Padding(
                                            padding:
                                                const EdgeInsets.only(top: 12),
                                            child: Semantics(
                                                liveRegion: true,
                                                child: Text(error!,
                                                    style: const TextStyle(
                                                        color: FieldColors
                                                            .danger)))),
                                      if (locked && !verify)
                                        ValueListenableBuilder<int>(
                                            valueListenable: wait,
                                            builder: (context, n, _) =>
                                                Text('Try again in ${n}s')),
                                      const SizedBox(height: 20),
                                      FilledButton(
                                          onPressed:
                                              busy || locked ? null : advance,
                                          child: busy
                                              ? const SizedBox.square(
                                                  dimension: 21,
                                                  child: CircularProgressIndicator(
                                                      strokeWidth: 2,
                                                      semanticsLabel:
                                                          'Contacting SproutSync'))
                                              : Text(action)),
                                      if (!done && !verify)
                                        TextButton(
                                            onPressed: busy ? null : exit,
                                            child: const Text(
                                                'Already registered? Sign in')),
                                    ]))))))));
  }
}
