import 'dart:async';

import 'package:flutter/material.dart';

import 'core/network/api_client.dart';
import 'core/network/api_exceptions.dart';
import 'core/storage/token_storage.dart';
import 'core/theme/app_colors.dart';
import 'core/theme/app_theme.dart';
import 'models/user_model.dart';
import 'screens/auth/change_password_screen.dart';
import 'screens/auth/login_screen.dart';
import 'screens/dashboard/member_dashboard.dart';
import 'services/auth_service.dart';
import 'services/church_service.dart';
import 'services/daily_verse_service.dart';
import 'services/event_service.dart';
import 'services/member_service.dart';
import 'services/notification_service.dart';
import 'services/payment_service.dart';
import 'services/post_service.dart';
import 'core/theme/theme_settings.dart';
import 'i18n/app_language.dart';
import 'i18n/language_service.dart';
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await loadThemeSetting();
  await loadLanguageSetting();

  // Your existing tokenStorage and service setup continues here.
  WidgetsFlutterBinding.ensureInitialized();
  final tokenStorage = TokenStorage();
  final apiClient = ApiClient(tokenStorage);
  final authService = AuthService(
    apiClient: apiClient,
    tokenStorage: tokenStorage,
  );
  final notificationService = NotificationService(apiClient);
  final churchService = ChurchService(apiClient);
  final memberService = MemberService(apiClient);
  final postService = PostService(apiClient);
  final eventService = EventService(apiClient);
  final paymentService = PaymentService(apiClient);
  final dailyVerseService = DailyVerseService(apiClient);
  runApp(
    ChurchMemberApp(
      authService: authService,
      churchService: churchService,
      memberService: memberService,
      postService: postService,
      eventService: eventService,
      paymentService: paymentService,
      notificationService: notificationService,
      dailyVerseService: dailyVerseService,
    ),
  );
}

class ChurchMemberApp extends StatelessWidget {
  final AuthService authService;
  final ChurchService churchService;
  final MemberService memberService;
  final PostService postService;
  final EventService eventService;
  final PaymentService paymentService;
  final NotificationService notificationService;
  final DailyVerseService dailyVerseService;

  const ChurchMemberApp({
    super.key,
    required this.authService,
    required this.churchService,
    required this.memberService,
    required this.postService,
    required this.eventService,
    required this.paymentService,
    required this.notificationService,
    required this.dailyVerseService,
  });

  @override
Widget build(BuildContext context) {
  // Rebuilds the whole app instantly when the language changes in
  // Settings, the same way dark mode already works.
  return ValueListenableBuilder<AppLanguage>(
    valueListenable: appLanguage,
    builder: (context, language, child) {
      return ValueListenableBuilder<bool>(
        valueListenable: darkModeEnabled,
        builder: (context, enabled, child) {
          return MaterialApp(
            title: 'Church Member',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            darkTheme: AppTheme.darkTheme,
            themeMode: enabled ? ThemeMode.dark : ThemeMode.light,
            home: child,
          );
        },
        child: child,
      );
    },
    child: _SessionGate(
      authService: authService,
      churchService: churchService,
      memberService: memberService,
      postService: postService,
      eventService: eventService,
      paymentService: paymentService,
      notificationService: notificationService,
      dailyVerseService: dailyVerseService,
    ),
  );
}
}

/// Shared-element tag for the gradient church icon. The splash icon and
/// the existing brand icon at the top of the login screen carry this tag,
/// so the icon flies from the splash into its place on the login screen.
/// (The dashboard has no matching church icon — its top bar has the user
/// avatar with a gradient ring — so the dashboard transition flies the
/// icon into that avatar ring with the manual animation in _SessionGate.)
const String _brandHeroTag = 'church-member-brand-icon';

double _lerpDouble(double begin, double end, double t) {
  return begin + (end - begin) * t;
}

/// Hero rect tween: Material arc path, eased with easeInOutCubic so the
/// icon accelerates and settles instead of moving at a constant speed.
class _CurvedArcRectTween extends MaterialRectArcTween {
  _CurvedArcRectTween({super.begin, super.end});

  @override
  Rect lerp(double t) {
    return super.lerp(Curves.easeInOutCubic.transform(t));
  }
}

class _SessionGate extends StatefulWidget {
  final AuthService authService;
  final ChurchService churchService;
  final MemberService memberService;
  final PostService postService;
  final EventService eventService;
  final PaymentService paymentService;
  final NotificationService notificationService;
  final DailyVerseService dailyVerseService;

  const _SessionGate({
    required this.authService,
    required this.churchService,
    required this.memberService,
    required this.postService,
    required this.eventService,
    required this.paymentService,
    required this.notificationService,
    required this.dailyVerseService,
  });

  @override
  State<_SessionGate> createState() => _SessionGateState();
}

class _SessionGateState extends State<_SessionGate>
    with SingleTickerProviderStateMixin {
  // Splash stays fully visible at least this long (counted from the
  // first painted splash frame), then the shared-element transition
  // runs. If restoring the session takes longer, the splash (with its
  // loading indicator) stays until the decision is ready.
  static const Duration _minSplashDuration = Duration(milliseconds: 900);
  static const Duration _transitionDuration = Duration(milliseconds: 800);

  final GlobalKey _splashIconKey = GlobalKey();

  late Future<UserModel?> _session;
  late final AnimationController _flightController;
  late final CurvedAnimation _flightAnimation;
  Timer? _minSplashTimer;

  bool _sessionResolved = false;
  bool _passwordChanged = false;
  UserModel? _user;
  Object? _sessionError;
  bool _minSplashElapsed = false;
  bool _transitionStarted = false;
  // Dashboard only: the flying icon layer is on screen.
  bool _flightStarted = false;
  bool _flightFinished = false;
  // Login only: splash text/spinner are fading out for the Hero flight.
  bool _leaving = false;
  Offset? _iconStartCenter;

  @override
  void initState() {
    super.initState();
    _flightController = AnimationController(
      vsync: this,
      duration: _transitionDuration,
    );
    _flightAnimation = CurvedAnimation(
      parent: _flightController,
      curve: Curves.easeInOutCubic,
    );
    _flightController.addStatusListener((status) {
      if (status == AnimationStatus.completed && mounted) {
        setState(() {
          _flightFinished = true;
        });
      }
    });
    _startSessionCheck();
  }

  void _startSessionCheck() {
    _sessionResolved = false;
    _user = null;
    _sessionError = null;
    _minSplashElapsed = false;
    _transitionStarted = false;
    _flightStarted = false;
    _flightFinished = false;
    _leaving = false;
    _iconStartCenter = null;
    _flightController.reset();

    _minSplashTimer?.cancel();
    // Start the minimum-display clock only after the splash has actually
    // been painted for one frame. Counting from initState let a slow
    // first frame consume the whole splash before anything reached the
    // screen (white screen, then dashboard).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _minSplashElapsed) {
        return;
      }
      _minSplashTimer?.cancel();
      _minSplashTimer = Timer(_minSplashDuration, () {
        _minSplashElapsed = true;
        _maybeStartTransition();
      });
    });

    final session = widget.authService.restoreSession();
    _session = session;
    unawaited(
      session.then<void>(
        (user) {
          if (!mounted || !identical(_session, session)) {
            return;
          }
          setState(() {
            _sessionResolved = true;
            _user = user;
          });
          _maybeStartTransition();
        },
        onError: (Object error) {
          if (!mounted || !identical(_session, session)) {
            return;
          }
          // The error screen shows directly; there is no destination
          // to transition to. Try Again restarts the check, and a
          // later success runs the shared-element transition.
          setState(() {
            _sessionResolved = true;
            _sessionError = error;
          });
        },
      ),
    );
  }

  void _maybeStartTransition() {
    if (!mounted ||
        !_sessionResolved ||
        _sessionError != null ||
        !_minSplashElapsed ||
        _transitionStarted) {
      return;
    }
    _transitionStarted = true;

    if (_user == null) {
      // Logged out: fade the splash text/spinner, then replace this
      // route with the login screen. The Hero icon flies from the
      // splash centre into the brand icon at the top of the login
      // screen while the login screen fades in. pushReplacement means
      // the back button cannot return to the splash.
      setState(() {
        _leaving = true;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) {
          return;
        }
        Navigator.of(context).pushReplacement(
          PageRouteBuilder<void>(
            transitionDuration: _transitionDuration,
            reverseTransitionDuration: _transitionDuration,
            pageBuilder: (context, animation, secondaryAnimation) {
              return _loginScreen();
            },
            transitionsBuilder:
                (context, animation, secondaryAnimation, child) {
              return FadeTransition(
                opacity: CurvedAnimation(
                  parent: animation,
                  curve: Curves.easeInOutCubic,
                ),
                child: child,
              );
            },
          ),
        );
      });
      return;
    }

    // Logged in: measure where the splash icon actually is on screen,
    // then fly it into the avatar ring at the top of the dashboard
    // while the dashboard fades in underneath.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      final renderObject = _splashIconKey.currentContext
          ?.findRenderObject();
      if (renderObject is RenderBox && renderObject.hasSize) {
        _iconStartCenter = renderObject.localToGlobal(
          renderObject.size.center(Offset.zero),
        );
      }
      setState(() {
        _flightStarted = true;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _flightStarted && !_flightFinished) {
          _flightController.forward();
        }
      });
    });
  }

  void _retry() {
    setState(_startSessionCheck);
  }

  @override
  void dispose() {
    _minSplashTimer?.cancel();
    _flightAnimation.dispose();
    _flightController.dispose();
    super.dispose();
  }

  Widget _loginScreen() {
    return LoginScreen(
      authService: widget.authService,
      churchService: widget.churchService,
      memberService: widget.memberService,
      postService: widget.postService,
      eventService: widget.eventService,
      paymentService: widget.paymentService,
      notificationService: widget.notificationService,
      dailyVerseService: widget.dailyVerseService,
    );
  }

  Widget _dashboard(UserModel user) {
    return MemberDashboard(
      user: user,
      authService: widget.authService,
      churchService: widget.churchService,
      memberService: widget.memberService,
      postService: widget.postService,
      eventService: widget.eventService,
      paymentService: widget.paymentService,
      notificationService: widget.notificationService,
      dailyVerseService: widget.dailyVerseService,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_sessionResolved && _sessionError != null) {
      final error = _sessionError;
      final message = error is ApiException
          ? error.message
          : 'Unable to restore your session. Please try again.';

      return _StartupErrorScreen(message: message, onRetry: _retry);
    }

    final user = _user;

    // Signed in with a temporary password (Stage 2): choose a new
    // password before the dashboard, also on session restore.
    if (_sessionResolved &&
        user != null &&
        user.mustChangePassword &&
        !_passwordChanged) {
      return ChangePasswordScreen(
        authService: widget.authService,
        forced: true,
        onChanged: () => setState(() => _passwordChanged = true),
      );
    }

    // Still restoring, or logged out (splash stays until the Hero
    // transition replaces this route with the login screen).
    if (!_sessionResolved || user == null) {
      return _StartupLoadingScreen(
        iconKey: _splashIconKey,
        textOpacity: _leaving ? 0 : 1,
        animateTextOpacity: true,
      );
    }

    // Logged in: dashboard underneath fading in, splash fading out,
    // and the gradient church icon flying from the splash centre into
    // the avatar ring at the top-left of the dashboard. The dashboard
    // is passed as the AnimatedBuilder child so it is not rebuilt on
    // every animation frame, and the wrapper structure stays the same
    // after the flight so the dashboard state is preserved.
    return AnimatedBuilder(
      animation: _flightAnimation,
      child: _dashboard(user),
      builder: (context, child) {
        final progress = _flightAnimation.value;
        final size = MediaQuery.sizeOf(context);
        final topPadding = MediaQuery.paddingOf(context).top;

        // Splash icon centre (measured; estimate as fallback).
        final startCenter = _iconStartCenter ??
            Offset(size.width / 2, size.height / 2 - 60);
        // Avatar centre in the dashboard top bar: titleSpacing 18 +
        // half of the 47.4-wide gradient-ring avatar, vertically
        // centred in the 68-high toolbar below the status bar.
        final endCenter = Offset(18 + 23.7, topPadding + 34);
        final center = Offset.lerp(startCenter, endCenter, progress)!;
        final iconSize = _lerpDouble(82, 47.4, progress);
        // Church glyph fades out in the second half as the avatar
        // photo/initials take over; the gradient container becomes
        // the avatar's gradient ring, then fades away at the end.
        final glyphOpacity =
            1 - ((progress - 0.55) / 0.45).clamp(0.0, 1.0);
        final flyingOpacity =
            1 - ((progress - 0.78) / 0.22).clamp(0.0, 1.0);

        return Stack(
          children: [
            Positioned.fill(
              child: Opacity(
                opacity: progress,
                child: IgnorePointer(
                  ignoring: !_flightFinished,
                  child: ExcludeSemantics(
                    excluding: !_flightFinished,
                    child: child,
                  ),
                ),
              ),
            ),
            if (!_flightFinished)
              Positioned.fill(
                child: Opacity(
                  opacity: 1 - progress,
                  child: _StartupLoadingScreen(
                    iconKey: _splashIconKey,
                    showIcon: !_flightStarted,
                    textOpacity: 1 - progress,
                  ),
                ),
              ),
            if (_flightStarted && !_flightFinished)
              Positioned(
                left: center.dx - iconSize / 2,
                top: center.dy - iconSize / 2,
                width: iconSize,
                height: iconSize,
                child: IgnorePointer(
                  child: Opacity(
                    opacity: flyingOpacity,
                    child: _BrandIcon(
                      size: iconSize,
                      radius: _lerpDouble(26, iconSize / 2, progress),
                      glyphSize: _lerpDouble(43, 24, progress),
                      glyphOpacity: glyphOpacity,
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// The gradient church icon shared by the splash, the login brand
/// header, and the dashboard flight. [size] is the container size;
/// [radius] morphs it from the splash's rounded square to a circle.
class _BrandIcon extends StatelessWidget {
  final double size;
  final double radius;
  final double glyphSize;
  final double glyphOpacity;
  final double borderWidth;

  const _BrandIcon({
    this.size = 82,
    this.radius = 26,
    this.glyphSize = 43,
    this.glyphOpacity = 1,
    this.borderWidth = 0,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: AppColors.primaryGradient,
        borderRadius: BorderRadius.circular(radius),
        border: borderWidth > 0
            ? Border.all(
                color: AppColors.primary.withValues(alpha: 0.2),
                width: borderWidth,
              )
            : null,
        boxShadow: const [
          BoxShadow(
            color: Color(0x3D4F46E5),
            blurRadius: 26,
            offset: Offset(0, 12),
          ),
        ],
      ),
      child: Opacity(
        opacity: glyphOpacity.clamp(0.0, 1.0),
        child: Icon(
          Icons.church_rounded,
          size: glyphSize,
          color: Colors.white,
        ),
      ),
    );
  }
}

class _StartupLoadingScreen extends StatelessWidget {
  final GlobalKey? iconKey;
  final bool showIcon;
  final double textOpacity;
  final bool animateTextOpacity;

  const _StartupLoadingScreen({
    this.iconKey,
    this.showIcon = true,
    this.textOpacity = 1,
    this.animateTextOpacity = false,
  });

  @override
  Widget build(BuildContext context) {
    final textColumn = Column(
      mainAxisSize: MainAxisSize.min,
      children: const [
        Text(
          'Church Member',
          style: TextStyle(
            color: AppColors.textPrimary,
            fontSize: 21,
            fontWeight: FontWeight.w800,
            letterSpacing: -0.3,
          ),
        ),
        SizedBox(height: 6),
        Text(
          'Connecting you to your community',
          style: TextStyle(
            color: AppColors.textSecondary,
            fontSize: 12,
          ),
        ),
        SizedBox(height: 24),
        SizedBox(
          width: 28,
          height: 28,
          child: CircularProgressIndicator(strokeWidth: 2.6),
        ),
      ],
    );

    return Scaffold(
      backgroundColor: AppColors.background,
      body: Stack(
        children: [
          const Positioned(
            top: -100,
            right: -90,
            child: _StartupOrb(size: 250, color: Color(0x226366F1)),
          ),
          const Positioned(
            bottom: -90,
            left: -100,
            child: _StartupOrb(size: 240, color: Color(0x1F14B8A6)),
          ),
          Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 82,
                  height: 82,
                  child: showIcon
                      ? Hero(
                          key: iconKey,
                          tag: _brandHeroTag,
                          createRectTween: (begin, end) =>
                              _CurvedArcRectTween(begin: begin, end: end),
                          flightShuttleBuilder: (
                            flightContext,
                            animation,
                            flightDirection,
                            fromHeroContext,
                            toHeroContext,
                          ) {
                            // Morph the rounded-square splash icon
                            // into the circular login brand icon
                            // (68 gradient circle inside a 1.5 ring,
                            // 76 outer) while it flies.
                            return AnimatedBuilder(
                              animation: animation,
                              builder: (context, child) {
                                final t = Curves.easeInOutCubic
                                    .transform(
                                  animation.value.clamp(0.0, 1.0),
                                );
                                return LayoutBuilder(
                                  builder: (context, constraints) {
                                    final size = constraints.maxWidth;
                                    return _BrandIcon(
                                      size: size,
                                      radius: _lerpDouble(
                                        26,
                                        size / 2,
                                        t,
                                      ),
                                      glyphSize: size *
                                          _lerpDouble(
                                            43 / 82,
                                            34 / 76,
                                            t,
                                          ),
                                      borderWidth:
                                          _lerpDouble(0, 1.5, t),
                                    );
                                  },
                                );
                              },
                            );
                          },
                          child: const _BrandIcon(),
                        )
                      : null,
                ),
                const SizedBox(height: 22),
                if (animateTextOpacity)
                  AnimatedOpacity(
                    opacity: textOpacity.clamp(0.0, 1.0),
                    duration: const Duration(milliseconds: 350),
                    child: textColumn,
                  )
                else
                  Opacity(
                    opacity: textOpacity.clamp(0.0, 1.0),
                    child: textColumn,
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StartupOrb extends StatelessWidget {
  final double size;
  final Color color;

  const _StartupOrb({required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    );
  }
}

class _StartupErrorScreen extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _StartupErrorScreen({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Container(
                padding: const EdgeInsets.all(26),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: AppColors.border),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x14101828),
                      blurRadius: 28,
                      offset: Offset(0, 12),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 66,
                      height: 66,
                      decoration: const BoxDecoration(
                        color: AppColors.surfaceMuted,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.cloud_off_rounded,
                        size: 32,
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Could not connect',
                      style: TextStyle(
                        fontSize: 21,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 9),
                    Text(
                      message,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: AppColors.textSecondary,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 22),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: onRetry,
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('Try Again'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
