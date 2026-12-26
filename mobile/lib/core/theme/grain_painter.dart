import 'package:flutter/material.dart';
import 'sprout_tokens.dart';

/// A static texture that never schedules a frame.
class GrainPainter extends CustomPainter {
  /// Forest header dots.
  const GrainPainter();
  @override
  void paint(Canvas canvas, Size size) {
    final dot = Paint()..color = FieldColors.lime.withValues(alpha: .09);
    for (double x = 11; x < size.width; x += 22) {
      for (double y = 11; y < size.height; y += 22) {
        canvas.drawCircle(Offset(x, y), .95, dot);
      }
    }
  }

  @override
  bool shouldRepaint(GrainPainter oldDelegate) => false;
}
