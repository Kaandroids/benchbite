Pod::Spec.new do |s|
  s.name           = 'BackgroundTime'
  s.version        = '1.0.0'
  s.summary        = 'Time in the background for work under way'
  s.description    = 'Asks iOS for time to finish work under way once the app goes to the background (ADR 0197).'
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

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
