$ErrorActionPreference = "Stop"
function F($name, $ffArgs) {
  Write-Host "== $name"
  $p = Start-Process -FilePath ffmpeg -ArgumentList $ffArgs -NoNewWindow -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "ffmpeg failed: $name ($($p.ExitCode))" }
}
$src='public/media/source'
$alarm='public/media/audio/alarm.mp3'
# kitchen
F 'kitchen' @('-y','-i',"$src/flames-burst.mp4",'-i',"$src/smoke-white.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1280:720,crop=1280:720,eq=contrast=1.1:saturation=1.2:gamma=1.05,format=rgba[fire];[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.30[sm];[fire][sm]overlay=0:0:shortest=1,format=yuv420p[v]",'-map','[v]','-map','2:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/kitchen/kitchen-fire.mp4')
# warehouse
F 'warehouse' @('-y','-i',"$src/smoke-black.mp4",'-i',"$src/flames-burst.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1280:720,eq=brightness=-0.05:contrast=1.15[bg];[1:v]scale=900:506,format=rgba,colorchannelmixer=aa=0.70[fire];[bg][fire]overlay=190:180:shortest=1,format=yuv420p[v]",'-map','[v]','-map','2:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/warehouse/warehouse-fire.mp4')
# gas station
F 'gas' @('-y','-i',"$src/industrial.mp4",'-i',"$src/flames-burst.mp4",'-i',"$src/smoke-black.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1280:720,eq=brightness=-0.15:saturation=0.6[bg];[1:v]scale=1100:620,format=rgba,colorchannelmixer=aa=0.50[fire];[2:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.30[sm];[bg][fire]overlay=90:80:shortest=1[tmp];[tmp][sm]overlay=0:0:shortest=1,format=yuv420p[v]",'-map','[v]','-map','3:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/gas-station/gas-station-fire.mp4')
# building
F 'building' @('-y','-i',"$src/smoke-white.mp4",'-i',"$src/flames-burst.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1280:720,eq=brightness=-0.1:contrast=1.1,colorbalance=rs=0.2:gs=-0.05:bs=-0.1[bg];[1:v]scale=1000:562,format=rgba,colorchannelmixer=aa=0.60[fire];[bg][fire]overlay=140:140:shortest=1,format=yuv420p[v]",'-map','[v]','-map','2:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/building/building-fire.mp4')
# electrical panel
F 'panel' @('-y','-i',"$src/flames-burst.mp4",'-i',"$src/smoke-white.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1600:900,crop=1280:720,eq=contrast=1.2:saturation=0.9,format=rgba[fire];[1:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.25[sm];[fire][sm]overlay=0:0:shortest=1,format=yuv420p[v]",'-map','[v]','-map','2:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/electrical-panel/electrical-panel-fire.mp4')
# industrial
F 'industrial' @('-y','-i',"$src/industrial.mp4",'-i',"$src/flames-burst.mp4",'-i',"$src/smoke-black.mp4",'-i',$alarm,'-filter_complex',"[0:v]scale=1280:720,eq=brightness=-0.1[bg];[1:v]scale=900:506,format=rgba,colorchannelmixer=aa=0.60[fire];[2:v]scale=1280:720,format=rgba,colorchannelmixer=aa=0.25[sm];[bg][fire]overlay=200:160:shortest=1[tmp];[tmp][sm]overlay=0:0:shortest=1,format=yuv420p[v]",'-map','[v]','-map','3:a','-t','8','-c:v','libx264','-preset','veryfast','-crf','28','-c:a','aac','-b:a','96k','-movflags','+faststart','public/media/rooms/industrial/industrial-fire.mp4')
# safe/calmed clips (no siren, desaturated smoke)
F 'transformer-safe' @('-y','-loop','1','-i',"$src/transformer-yard.jpg",'-filter_complex',"scale=1280:720,zoompan=z='min(zoom+0.0004,1.05)':d=150:s=1280x720:fps=30,format=yuv420p[v]",'-map','[v]','-t','5','-c:v','libx264','-preset','veryfast','-crf','28','-movflags','+faststart','public/media/rooms/transformer/transformer-safe.mp4')
F 'generic-safe' @('-y','-i',"$src/smoke-white.mp4",'-filter_complex',"scale=1280:720,eq=brightness=-0.2:saturation=0.15,colorbalance=bs=0.1,format=yuv420p[v]",'-map','[v]','-t','5','-an','-c:v','libx264','-preset','veryfast','-crf','28','-movflags','+faststart','public/media/rooms/building/building-safe.mp4')
Write-Host 'ALL DONE'
