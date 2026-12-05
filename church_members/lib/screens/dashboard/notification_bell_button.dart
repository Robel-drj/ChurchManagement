import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../services/notification_service.dart';
import 'member_notifications_page.dart';
import 'package:iconsax/iconsax.dart';

class NotificationBellButton extends StatefulWidget {
  final String churchId;
  final NotificationService notificationService;

  const NotificationBellButton({
    super.key,
    required this.churchId,
    required this.notificationService,
  });

  @override
  State<NotificationBellButton> createState() => _NotificationBellButtonState();
}

class _NotificationBellButtonState extends State<NotificationBellButton> {
  int _unreadCount = 0;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _loadUnreadCount();
  }

  Future<void> _loadUnreadCount() async {
    if (_loading) return;

    setState(() => _loading = true);

    try {
      final result = await widget.notificationService.getInbox(
        churchId: widget.churchId,
        page: 1,
        limit: 1,
      );

      if (!mounted) return;

      setState(() {
        _unreadCount = result.unreadCount;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  Future<void> _openInbox() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => MemberNotificationsPage(
          churchId: widget.churchId,
          notificationService: widget.notificationService,
        ),
      ),
    );

    if (mounted) {
      await _loadUnreadCount();
    }
  }

@override
  Widget build(BuildContext context) {
    final hasUnread = _unreadCount > 0;
    final badgeText = _unreadCount > 99 ? '99+' : _unreadCount.toString();
    final colors = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Tooltip(
      message: 'Messages',
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: _openInbox,
          borderRadius: BorderRadius.circular(24),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 240),
            curve: Curves.easeOutCubic,
            height: 42,
            padding: EdgeInsets.symmetric(horizontal: hasUnread ? 12 : 10),
            decoration: BoxDecoration(
              color: hasUnread
                  ? AppColors.primary.withValues(alpha: 0.12)
                  : colors.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(
                color: hasUnread
                    ? AppColors.primary.withValues(alpha: 0.35)
                    : (isDark
                          ? colors.outlineVariant
                          : const Color(0xFFDCE4FF)),
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  hasUnread ? Iconsax.message5 : Iconsax.message,
                  size: 21,
                  color: hasUnread ? AppColors.primary : colors.onSurface,
                ),
                if (hasUnread) ...[
                  const SizedBox(width: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2.5,
                    ),
                    decoration: BoxDecoration(
                      gradient: AppColors.primaryGradient,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      badgeText,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        height: 1.0,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ] else if (_loading) ...[
                  const SizedBox(width: 4),
                  Container(
                    width: 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: 0.5),
                      shape: BoxShape.circle,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}