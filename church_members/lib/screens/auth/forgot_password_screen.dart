import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/network/api_exceptions.dart';
import '../../core/theme/app_colors.dart';
import '../../i18n/language_service.dart';
import '../../models/church_model.dart';
import '../../services/auth_service.dart';
import '../../services/church_service.dart';
import '../../widgets/app_button.dart';
import '../../widgets/app_text_field.dart';

/// Forgot password, Stage 1.
///
/// Two options:
/// 1. "I have email" — a 6-digit code is emailed ONLY to the email
///    saved at registration, then the member sets a new password.
/// 2. "I cannot access email" — Stage 2: phone/member number +
///    church request to the church admin list.
class ForgotPasswordScreen extends StatefulWidget {
  final AuthService authService;
  final ChurchService churchService;

  const ForgotPasswordScreen({
    super.key,
    required this.authService,
    required this.churchService,
  });

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

enum _ForgotStep { choose, email, code, askAdmin }

enum _CodeState { none, verifying, success, error }

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _emailFormKey = GlobalKey<FormState>();
  final _askAdminFormKey = GlobalKey<FormState>();
  final _identifierController = TextEditingController();
  List<ChurchModel> _churches = [];
  ChurchModel? _selectedChurch;
  bool _loadingChurches = false;
  bool _requestSent = false;
  final _codeFormKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _newPasswordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  final List<TextEditingController> _codeControllers =
      List.generate(6, (_) => TextEditingController());
  final List<FocusNode> _codeFocusNodes =
      List.generate(6, (_) => FocusNode());

  _ForgotStep _step = _ForgotStep.choose;
  bool _loading = false;
  // Auto-verify (like invitation OTP): the new-password form stays
  // hidden until the sixth digit verifies and the backend returns
  // a verification proof.
  _CodeState _codeState = _CodeState.none;
  String? _verificationProof;
  String? _codeError;
  String _lastAttemptedCode = '';
  bool _obscureNewPassword = true;
  bool _obscureConfirmPassword = true;

  @override
  void dispose() {
    _emailController.dispose();
    _identifierController.dispose();
    _newPasswordController.dispose();
    _confirmPasswordController.dispose();
    for (final controller in _codeControllers) {
      controller.dispose();
    }
    for (final node in _codeFocusNodes) {
      node.dispose();
    }
    super.dispose();
  }

  String get _code =>
      _codeControllers.map((controller) => controller.text).join();

  void _showMessage(String message, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: error ? AppColors.error : AppColors.success,
      ),
    );
  }

  void _resetCodeUi() {
    _verificationProof = null;
    _codeState = _CodeState.none;
    _codeError = null;
    _lastAttemptedCode = '';
    for (final controller in _codeControllers) {
      controller.clear();
    }
    _newPasswordController.clear();
    _confirmPasswordController.clear();
  }

  Future<void> _sendCode() async {
    // On resend the email form is not on screen; only validate it
    // on the email step.
    if (_step == _ForgotStep.email &&
        !_emailFormKey.currentState!.validate()) {
      return;
    }

    setState(() => _loading = true);
    try {
      await widget.authService.requestPasswordReset(
        email: _emailController.text,
      );
      if (!mounted) return;
      setState(() {
        _resetCodeUi();
        _step = _ForgotStep.code;
      });
      _showMessage(tr('auth.codeSent'));
    } on ApiException catch (error) {
      if (!mounted) return;
      _showMessage(error.message, error: true);
    } catch (_) {
      if (!mounted) return;
      _showMessage(tr('auth.resetFailed'), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _onCodeChanged(int index, String value) {
    final digits = value.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.length > 1) {
      // Paste / autofill: spread the digits across the boxes.
      for (var i = 0; i < 6; i++) {
        final pos = index + i;
        if (pos > 5) break;
        _codeControllers[pos].text =
            i < digits.length ? digits[i] : '';
      }
      final next = index + digits.length;
      _codeFocusNodes[next > 5 ? 5 : next].requestFocus();
    } else {
      if (digits.isNotEmpty && index < 5) {
        _codeFocusNodes[index + 1].requestFocus();
      } else if (digits.isEmpty && index > 0) {
        _codeFocusNodes[index - 1].requestFocus();
      }
    }

    // Editing clears the red state; completing a changed code
    // verifies again automatically.
    if (_codeState == _CodeState.error) {
      setState(() {
        _codeState = _CodeState.none;
        _codeError = null;
      });
    }
    if (_code.length == 6 && _code != _lastAttemptedCode) {
      _verifyCode();
    }
  }

  Future<void> _verifyCode() async {
    final code = _code;
    if (code.length != 6 || _codeState == _CodeState.verifying) return;
    _lastAttemptedCode = code;
    setState(() {
      _codeState = _CodeState.verifying;
      _codeError = null;
    });
    try {
      final proof = await widget.authService.verifyPasswordResetCode(
        email: _emailController.text,
        code: code,
      );
      if (!mounted || _code != code) return;
      setState(() {
        _verificationProof = proof;
        _codeState = _CodeState.success;
      });
      FocusScope.of(context).unfocus();
    } on ApiException catch (error) {
      if (!mounted || _code != code) return;
      setState(() {
        _codeState = _CodeState.error;
        _codeError = error.message.contains('Too many')
            ? tr('auth.codeTooManyTries')
            : tr('auth.codeInvalid');
      });
    } catch (_) {
      if (!mounted || _code != code) return;
      setState(() {
        _codeState = _CodeState.error;
        _codeError = tr('auth.resetFailed');
        // Network failure is not a wrong code: allow retry by
        // editing, or completing the same code again.
        _lastAttemptedCode = '';
      });
    }
  }

  Future<void> _resetPassword() async {
    final proof = _verificationProof;
    if (proof == null) return;
    if (!_codeFormKey.currentState!.validate()) return;

    setState(() => _loading = true);
    try {
      await widget.authService.resetPassword(
        email: _emailController.text,
        verificationProof: proof,
        newPassword: _newPasswordController.text,
      );
      if (!mounted) return;
      _showMessage(tr('auth.passwordResetDone'));
      Navigator.of(context).pop();
    } on ApiException catch (error) {
      if (!mounted) return;
      if (error.message.contains('Verification expired')) {
        // Proof died: hide the form again and ask for a new code.
        setState(_resetCodeUi);
        _showMessage(tr('auth.codeInvalid'), error: true);
      } else {
        _showMessage(error.message, error: true);
      }
    } catch (_) {
      if (!mounted) return;
      _showMessage(tr('auth.resetFailed'), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openAskAdmin() async {
    setState(() {
      _step = _ForgotStep.askAdmin;
      _loadingChurches = _churches.isEmpty;
    });
    if (_churches.isNotEmpty) return;
    try {
      final churches = await widget.churchService.getActiveChurches();
      if (!mounted) return;
      setState(() {
        _churches = churches;
        _loadingChurches = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingChurches = false);
      _showMessage(tr('auth.askAdminFailed'), error: true);
    }
  }

  Future<void> _sendAdminRequest() async {
    if (!_askAdminFormKey.currentState!.validate()) return;
    if (_selectedChurch == null) {
      _showMessage(tr('auth.askAdminChurchRequired'), error: true);
      return;
    }
    setState(() => _loading = true);
    try {
      await widget.authService.requestAdminPasswordReset(
        identifier: _identifierController.text,
        churchId: _selectedChurch!.id,
      );
      if (!mounted) return;
      setState(() => _requestSent = true);
    } on ApiException catch (error) {
      if (!mounted) return;
      _showMessage(error.message, error: true);
    } catch (_) {
      if (!mounted) return;
      _showMessage(tr('auth.askAdminFailed'), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          tr('auth.forgotTitle'),
          style: const TextStyle(fontWeight: FontWeight.w800),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(22, 24, 22, 24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 430),
              child: Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: colors.surface,
                  borderRadius: BorderRadius.circular(26),
                  border: Border.all(
                    color: AppColors.border.withValues(alpha: 0.9),
                  ),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x0D101828),
                      blurRadius: 28,
                      offset: Offset(0, 12),
                    ),
                  ],
                ),
                child: switch (_step) {
                  _ForgotStep.choose => _buildChoose(),
                  _ForgotStep.email => _buildEmail(),
                  _ForgotStep.code => _buildCode(),
                  _ForgotStep.askAdmin => _buildAskAdmin(),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildChoose() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          tr('auth.forgotSubtitle'),
          style: const TextStyle(
            color: AppColors.textSecondary,
            fontSize: 13.5,
            height: 1.45,
          ),
        ),
        const SizedBox(height: 20),
        _OptionCard(
          icon: Icons.email_outlined,
          title: tr('auth.forgotHaveEmail'),
          hint: tr('auth.forgotHaveEmailHint'),
          onTap: () => setState(() => _step = _ForgotStep.email),
        ),
        const SizedBox(height: 14),
        _OptionCard(
          icon: Icons.admin_panel_settings_outlined,
          title: tr('auth.forgotNoEmail'),
          hint: tr('auth.forgotNoEmailHint'),
          onTap: _openAskAdmin,
        ),
      ],
    );
  }

  Widget _buildEmail() {
    return Form(
      key: _emailFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppTextField(
            label: tr('auth.registeredEmail'),
            hint: tr('auth.registeredEmailHint'),
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            prefixIcon: const Icon(Icons.email_outlined),
            validator: (value) {
              final email = value?.trim() ?? '';
              if (email.isEmpty) return tr('auth.emailRequired');
              if (!email.contains('@') || !email.contains('.')) {
                return tr('auth.emailInvalid');
              }
              return null;
            },
          ),
          const SizedBox(height: 12),
          Text(
            tr('auth.registeredEmailNote'),
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12.5,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 20),
          AppButton(
            text: tr('auth.sendCode'),
            loading: _loading,
            onPressed: _sendCode,
          ),
        ],
      ),
    );
  }

  Widget _buildCode() {
    return Form(
      key: _codeFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr('auth.enterCode'),
            style: const TextStyle(
              color: AppColors.textPrimary,
              fontSize: 15,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            tr('auth.codeExpires'),
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12.5,
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (var index = 0; index < 6; index++)
                SizedBox(
                  width: 46,
                  child: TextFormField(
                    controller: _codeControllers[index],
                    focusNode: _codeFocusNodes[index],
                    enabled: _codeState != _CodeState.verifying &&
                        _verificationProof == null,
                    keyboardType: TextInputType.number,
                    textAlign: TextAlign.center,
                    maxLength: 6,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                    ],
                    decoration: InputDecoration(
                      counterText: '',
                      contentPadding:
                          const EdgeInsets.symmetric(vertical: 14),
                      filled: _codeState == _CodeState.success ||
                          _codeState == _CodeState.error,
                      fillColor: _codeState == _CodeState.success
                          ? AppColors.success.withValues(alpha: 0.12)
                          : AppColors.error.withValues(alpha: 0.10),
                      enabledBorder: _codeBorder(),
                      focusedBorder: _codeBorder(width: 2),
                      disabledBorder: _codeBorder(),
                    ),
                    onChanged: (value) => _onCodeChanged(index, value),
                  ),
                ),
            ],
          ),
          if (_codeState == _CodeState.verifying) ...[
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
                const SizedBox(width: 10),
                Text(
                  tr('auth.codeVerifying'),
                  style: const TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 13,
                  ),
                ),
              ],
            ),
          ],
          if (_codeState == _CodeState.error && _codeError != null) ...[
            const SizedBox(height: 14),
            Text(
              _codeError!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: AppColors.error,
                fontSize: 13,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
          if (_codeState == _CodeState.success) ...[
            const SizedBox(height: 14),
            Text(
              tr('auth.codeVerified'),
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: AppColors.success,
                fontSize: 13,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
          // The new-password form opens only after verification.
          if (_verificationProof != null) ...[
          const SizedBox(height: 20),
          AppTextField(
            label: tr('auth.newPassword'),
            hint: tr('auth.newPasswordHint'),
            controller: _newPasswordController,
            obscureText: _obscureNewPassword,
            prefixIcon: const Icon(Icons.lock_outline_rounded),
            suffixIcon: IconButton(
              icon: Icon(
                _obscureNewPassword
                    ? Icons.visibility_off_outlined
                    : Icons.visibility_outlined,
              ),
              onPressed: () {
                setState(
                  () => _obscureNewPassword = !_obscureNewPassword,
                );
              },
            ),
            validator: (value) {
              if (value == null || value.length < 8) {
                return tr('auth.passwordTooShort');
              }
              return null;
            },
          ),
          const SizedBox(height: 16),
          AppTextField(
            label: tr('auth.confirmPassword'),
            hint: tr('auth.confirmPasswordHint'),
            controller: _confirmPasswordController,
            obscureText: _obscureConfirmPassword,
            prefixIcon: const Icon(Icons.lock_outline_rounded),
            suffixIcon: IconButton(
              icon: Icon(
                _obscureConfirmPassword
                    ? Icons.visibility_off_outlined
                    : Icons.visibility_outlined,
              ),
              onPressed: () {
                setState(
                  () =>
                      _obscureConfirmPassword = !_obscureConfirmPassword,
                );
              },
            ),
            validator: (value) {
              if (value != _newPasswordController.text) {
                return tr('auth.passwordsDoNotMatch');
              }
              return null;
            },
          ),
          const SizedBox(height: 20),
          AppButton(
            text: tr('auth.resetPassword'),
            loading: _loading,
            onPressed: _resetPassword,
          ),
          ],
          const SizedBox(height: 8),
          TextButton(
            onPressed: _loading ? null : _sendCode,
            child: Text(tr('auth.resendCode')),
          ),
        ],
      ),
    );
  }

  OutlineInputBorder _codeBorder({double width = 1.4}) {
    final color = switch (_codeState) {
      _CodeState.success => AppColors.success,
      _CodeState.error => AppColors.error,
      _ => AppColors.border,
    };
    return OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide(color: color, width: width),
    );
  }

  Widget _buildAskAdmin() {
    if (_requestSent) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Icon(
            Icons.check_circle_outline,
            color: AppColors.success,
            size: 40,
          ),
          const SizedBox(height: 14),
          Text(
            tr('auth.askAdminSent'),
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 13.5,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 20),
          AppButton(
            text: tr('auth.backToLogin'),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      );
    }

    return Form(
      key: _askAdminFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            tr('auth.askAdminTitle'),
            style: const TextStyle(
              color: AppColors.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            tr('auth.askAdminBody'),
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 13.5,
              height: 1.5,
            ),
          ),
          const SizedBox(height: 18),
          AppTextField(
            label: tr('auth.askAdminIdentifier'),
            hint: tr('auth.askAdminIdentifierHint'),
            controller: _identifierController,
            keyboardType: TextInputType.phone,
            prefixIcon: const Icon(Icons.phone_outlined),
            validator: (value) {
              if ((value?.trim() ?? '').isEmpty) {
                return tr('auth.askAdminIdentifierRequired');
              }
              return null;
            },
          ),
          const SizedBox(height: 16),
          if (_loadingChurches)
            Text(
              tr('auth.askAdminLoadingChurches'),
              style: const TextStyle(color: AppColors.textSecondary),
            )
          else
            DropdownButtonFormField<ChurchModel>(
              value: _selectedChurch,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: tr('auth.askAdminChurch'),
                prefixIcon: const Icon(Icons.church_outlined),
              ),
              items: [
                for (final church in _churches)
                  DropdownMenuItem<ChurchModel>(
                    value: church,
                    child: Text(church.name, overflow: TextOverflow.ellipsis),
                  ),
              ],
              onChanged: (church) =>
                  setState(() => _selectedChurch = church),
              validator: (value) =>
                  value == null ? tr('auth.askAdminChurchRequired') : null,
            ),
          const SizedBox(height: 20),
          AppButton(
            text: tr('auth.askAdminSend'),
            loading: _loading,
            onPressed: _sendAdminRequest,
          ),
        ],
      ),
    );
  }

}

class _OptionCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final String hint;
  final VoidCallback onTap;

  const _OptionCard({
    required this.icon,
    required this.title,
    required this.hint,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.border),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: AppColors.primary, size: 22),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      color: AppColors.textPrimary,
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    hint,
                    style: const TextStyle(
                      color: AppColors.textSecondary,
                      fontSize: 12.5,
                      height: 1.4,
                    ),
                  ),
                ],
              ),
            ),
            const Icon(
              Icons.arrow_forward_rounded,
              color: AppColors.primary,
              size: 18,
            ),
          ],
        ),
      ),
    );
  }
}
