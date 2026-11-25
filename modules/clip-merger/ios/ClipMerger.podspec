Pod::Spec.new do |s|
  s.name           = 'ClipMerger'
  s.version        = '0.1.0'
  s.summary        = '하루 영상을 기기 안에서 mp4 하나로 합친다'
  s.description    = 'AVMutableComposition + AVAssetExportSession으로 클립을 이어 붙이는 부팅 로컬 Expo 모듈'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
