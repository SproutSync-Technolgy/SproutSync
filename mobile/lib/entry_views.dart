import 'package:flutter/material.dart';
import 'field_widgets.dart';

/// Shared brand treatment for the welcome and public market.
class MarketHero extends StatelessWidget {
  /// Creates the photo header for the entry and market screens.
  const MarketHero(
      {super.key, required this.buyer, required this.content, this.help});

  /// Show the buyer directory heading and stats.
  final bool buyer;

  /// Extra controls displayed under the introduction.
  final List<Widget> content;

  /// Opens purchasing help without losing search state.
  final VoidCallback? help;
  @override
  Widget build(BuildContext context) {
    final radius = buyer
        ? const BorderRadius.vertical(bottom: Radius.circular(32))
        : BorderRadius.circular(32);
    return Container(
        decoration: BoxDecoration(
            borderRadius: radius,
            color: FieldColors.ink,
            image: const DecorationImage(
                image: AssetImage('assets/sprouts-harvest-bowl.jpg'),
                fit: BoxFit.cover,
                opacity: .24)),
        child: Container(
            decoration: BoxDecoration(
                borderRadius: radius,
                gradient: const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Color(0xd20e2a20)])),
            padding: buyer
                ? const EdgeInsets.fromLTRB(16, 16, 16, 24)
                : const EdgeInsets.fromLTRB(20, 20, 20, 30),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Container(
                    width: buyer ? 34 : 38,
                    height: buyer ? 34 : 38,
                    padding: const EdgeInsets.all(3),
                    decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12)),
                    child: Image.asset('assets/logo.png',
                        excludeFromSemantics: true)),
                const SizedBox(width: 10),
                Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                      const Text('SproutSync',
                          style: TextStyle(
                              fontSize: 17,
                              height: 1.1,
                              color: Colors.white,
                              fontWeight: FontWeight.w800)),
                      Text(
                          buyer
                              ? 'Guest browsing'
                              : 'Fresh sprouts, verified growers',
                          style: const TextStyle(
                              color: Color(0xffd6e7db),
                              fontSize: 11,
                              fontWeight: FontWeight.w600))
                    ])),
                if (help != null)
                  IconButton.filledTonal(
                      tooltip: 'Buying help',
                      style: IconButton.styleFrom(
                          backgroundColor: Colors.white12,
                          foregroundColor: Colors.white),
                      onPressed: help,
                      icon: const Icon(Icons.help_outline, size: 20))
              ]),
              SizedBox(height: buyer ? 20 : 82),
              Text.rich(
                  TextSpan(children: [
                    TextSpan(
                        text: buyer ? 'Fresh togue from ' : 'Fresh sprouts,\n'),
                    TextSpan(
                        text: buyer ? 'approved growers' : 'closer to you.',
                        style: const TextStyle(
                            color: FieldColors.lime,
                            fontStyle: FontStyle.italic,
                            fontWeight: FontWeight.w500)),
                    if (buyer) const TextSpan(text: ' near you')
                  ]),
                  style: TextStyle(
                      fontFamily: 'Fraunces',
                      fontSize: buyer ? 28 : 32,
                      height: 1.12,
                      fontWeight: FontWeight.w600,
                      color: Colors.white)),
              const SizedBox(height: 9),
              Text(
                  buyer
                      ? 'Browse and compare freely. No account, no cart, no online payment.'
                      : 'Find approved local growers — or keep an eye on your own chamber.',
                  style: const TextStyle(
                      color: Color(0xffe3efe7), fontSize: 14, height: 1.5)),
              ...content
            ])));
  }
}

/// Account types only choose the entry flow. Permissions come from the server.
class EntryChoices extends StatelessWidget {
  /// Creates the buyer or staff choice, or the role selection step.
  const EntryChoices(
      {super.key,
      required this.roles,
      required this.onSelect,
      required this.onBack});

  /// Show the staff role choices.
  final bool roles;

  /// Pass the next destination back to the sign-in flow.
  final ValueChanged<String> onSelect;

  /// Return to the previous choice.
  final VoidCallback onBack;

  Widget _choice(String key, IconData icon, String label, String subtitle,
      {String? quote, List<String> reasons = const []}) {
    final dark = key == 'buyer';
    final blue = key == 'evaluator';
    return Padding(
        padding: const EdgeInsets.only(top: 10),
        child: Material(
            color: dark ? FieldColors.ink : Colors.white,
            shape: RoundedRectangleBorder(
                side: BorderSide(
                    color: dark ? FieldColors.ink : const Color(0xffdee5dc)),
                borderRadius: BorderRadius.circular(24)),
            clipBehavior: Clip.antiAlias,
            elevation: dark ? 4 : 0,
            shadowColor: const Color(0x500e2a20),
            child: InkWell(
                onTap: () => onSelect(key),
                child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(children: [
                            Container(
                                height: 48,
                                width: 48,
                                decoration: BoxDecoration(
                                    borderRadius: BorderRadius.circular(16),
                                    color: dark
                                        ? FieldColors.lime
                                        : blue
                                            ? const Color(0xffeef6ff)
                                            : FieldColors.mint),
                                child: Icon(icon,
                                    color: dark
                                        ? FieldColors.ink
                                        : blue
                                            ? const Color(0xff174ee8)
                                            : FieldColors.forest,
                                    size: 22)),
                            const SizedBox(width: 12),
                            Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                  Text(label,
                                      style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w800,
                                          color: dark
                                              ? Colors.white
                                              : FieldColors.ink)),
                                  Text(subtitle,
                                      style: TextStyle(
                                          fontSize: 12,
                                          height: 1.35,
                                          color: dark
                                              ? const Color(0xffc7dece)
                                              : FieldColors.muted))
                                ])),
                            Icon(Icons.arrow_forward,
                                size: 19,
                                color: dark
                                    ? FieldColors.lime
                                    : const Color(0xffadbfaf)),
                          ]),
                          if (quote != null) ...[
                            const SizedBox(height: 10),
                            Text(quote, style: const TextStyle(fontSize: 13)),
                            const SizedBox(height: 6)
                          ],
                          for (final reason in reasons)
                            Padding(
                                padding: const EdgeInsets.only(top: 2),
                                child: Row(children: [
                                  const Icon(Icons.check_circle_outline,
                                      size: 14, color: FieldColors.forest),
                                  const SizedBox(width: 8),
                                  Expanded(
                                      child: Text(reason,
                                          style: const TextStyle(
                                              fontSize: 12,
                                              color: FieldColors.muted)))
                                ]))
                        ])))));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      body: SafeArea(
          child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 510),
                  child: SingleChildScrollView(
                      padding: roles
                          ? const EdgeInsets.fromLTRB(20, 12, 20, 24)
                          : const EdgeInsets.fromLTRB(12, 8, 12, 24),
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: roles
                              ? [
                                  Align(
                                      alignment: Alignment.centerLeft,
                                      child: IconButton.filledTonal(
                                          onPressed: onBack,
                                          tooltip: 'Back',
                                          style: IconButton.styleFrom(
                                              backgroundColor: Colors.white),
                                          icon: const Icon(Icons.arrow_back,
                                              size: 20))),
                                  const SizedBox(height: 14),
                                  const Text('STEP 1 OF 2 · YOUR ROLE',
                                      style: entryLabel),
                                  const SizedBox(height: 6),
                                  const Text('Which one are you?',
                                      style: entryTitle),
                                  const SizedBox(height: 6),
                                  const Text(
                                      "We'll open the right tools after you sign in.",
                                      style:
                                          TextStyle(color: FieldColors.muted)),
                                  const SizedBox(height: 12),
                                  _choice('operator', Icons.spa_outlined,
                                      'Grower', 'Operator account',
                                      quote:
                                          '“I grow sprouts in a SproutSync chamber.”',
                                      reasons: const [
                                        'See every tray’s progress at a glance',
                                        'Get alerts when water runs low',
                                        'Record harvests and sell to local buyers'
                                      ]),
                                  _choice(
                                      'evaluator',
                                      Icons.assignment_turned_in_outlined,
                                      'Quality checker',
                                      'Evaluator account',
                                      quote:
                                          '“I check sprout quality for growers.”',
                                      reasons: const [
                                        'Get quality-check requests from growers',
                                        'Score samples with a simple guided form',
                                        'Publish fair ratings buyers can trust'
                                      ]),
                                  const SizedBox(height: 12),
                                  OutlinedButton.icon(
                                      onPressed: () => onSelect('register'),
                                      icon: const Icon(
                                          Icons.person_add_alt_1_outlined,
                                          size: 19),
                                      label: const Text('Create an account')),
                                  const SizedBox(height: 14),
                                  Container(
                                      padding: const EdgeInsets.all(13),
                                      decoration: BoxDecoration(
                                          color: const Color(0xfffffae9),
                                          border: Border.all(
                                              color: const Color(0xfff5d66b)),
                                          borderRadius:
                                              BorderRadius.circular(16)),
                                      child: const Row(children: [
                                        Icon(Icons.verified_user_outlined,
                                            color: FieldColors.amber, size: 17),
                                        SizedBox(width: 9),
                                        Expanded(
                                            child: Text(
                                                'Administrators sign in from the web admin console with a 6-digit code.',
                                                style: TextStyle(
                                                    color: FieldColors.amber,
                                                    fontSize: 12)))
                                      ])),
                                ]
                              : [
                                  /// Creates the photo header for the entry and market screens.
                                  const MarketHero(buyer: false, content: []),
                                  const Padding(
                                      padding: EdgeInsets.fromLTRB(8, 23, 8, 0),
                                      child: Text(
                                          'How will you use SproutSync?',
                                          style: TextStyle(
                                              color: FieldColors.muted,
                                              fontSize: 12,
                                              fontWeight: FontWeight.w600))),
                                  _choice(
                                      'buyer',
                                      Icons.shopping_basket_outlined,
                                      "I'm buying sprouts",
                                      'Browse growers near you. No account needed.'),
                                  _choice(
                                      'staff',
                                      Icons.spa_outlined,
                                      'I grow or check sprouts',
                                      'Sign in as a grower or a quality checker.'),
                                  const SizedBox(height: 14),
                                  const Text(
                                      'Grower and evaluator accounts are approved by the administrator.',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                          fontSize: 11,
                                          color: FieldColors.muted))
                                ]))))));
}

/// Small step indicator used on authentication pages.
const entryLabel = TextStyle(
    color: FieldColors.forest,
    fontWeight: FontWeight.w700,
    fontSize: 11,
    letterSpacing: 1.5);

/// Display type for onboarding and sign-in.
const entryTitle = TextStyle(
    fontFamily: 'Fraunces',
    fontSize: 30,
    height: 1.1,
    fontWeight: FontWeight.w600);
