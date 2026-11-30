Pod::Spec.new do |s|
  s.name           = 'BenchbiteGoogleSignIn'
  s.version        = '1.0.0'
  s.summary        = 'Sign in with Google for Benchbite'
  s.description    = 'Gives an ID token with a nonce from the Google Sign-In SDK (ADR 0185).'
  s.license        = 'MIT'
  s.author         = 'Benchbite'
  s.homepage       = 'https://www.benchbite.com'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/Kaandroids/benchbite.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Exact, as ios/ and its Podfile.lock are not committed: raised by hand (ADR 0185).
  s.dependency 'GoogleSignIn', '10.1.0'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
