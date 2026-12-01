package com.benchbite.googlesignin

import android.content.pm.PackageManager
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Asks Google who the person is, with Credential Manager. The token is for the web client id, which
// the app's config writes into the manifest; the Android client of this package and signing key
// only lets Google give it.
class GoogleSignInModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleSignIn")

    Function("isConfigured") { webClientId() != null }

    // The ID token, with the nonce in it as given, or null when the person closed the sheet.
    AsyncFunction("signIn") Coroutine { nonce: String ->
      val activity = appContext.currentActivity
        ?: throw CodedException("ERR_GOOGLE_NO_SCREEN", "There is no screen to show Google's sheet on", null)
      val clientId = webClientId()
        ?: throw CodedException("ERR_GOOGLE_NOT_CONFIGURED", "The build has no Google client id", null)
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build())
        .build()
      val credential =
        try {
          CredentialManager.create(activity).getCredential(activity, request).credential
        } catch (error: GetCredentialCancellationException) {
          return@Coroutine null
        } catch (error: GetCredentialException) {
          throw CodedException("ERR_GOOGLE_SIGN_IN", error.message ?: error.type, error)
        }
      if (
        credential !is CustomCredential ||
          credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
      ) {
        throw CodedException("ERR_GOOGLE_SIGN_IN", "Google gave no ID token", null)
      }
      GoogleIdTokenCredential.createFrom(credential.data).idToken
    }
  }

  private fun webClientId(): String? {
    val context = appContext.reactContext ?: return null
    val info =
      context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    return info.metaData?.getString(WEB_CLIENT_ID)?.takeIf { it.isNotBlank() }
  }

  companion object {
    // The key modules/google-sign-in/plugin.js writes the web client id by.
    const val WEB_CLIENT_ID = "com.benchbite.googlesignin.WEB_CLIENT_ID"
  }
}
