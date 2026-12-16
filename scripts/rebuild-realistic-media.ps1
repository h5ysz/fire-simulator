param([switch]$PreviewOnly)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path ".").Path
$flames = Join-Path $root "public/media/source/flames-burst.mp4"
$smoke = Join-Path $root "public/media/source/smoke-black.mp4"
$work = Join-Path $root ".media-enhance-work/rendered"
New-Item -ItemType Directory -Path $work -Force | Out-Null

# The image background and flame anchor are different for every environment.
$rooms = @(
  @{ Name = "transformer"; Background = "public/media/source/transformer-yard.jpg"; Output = "public/media/rooms/transformer/transformer-fire.mp4"; CropX = 300; FireWidth = 300; AnchorX = 690; AnchorY = 500; SmokeWidth = 520 },
  @{ Name = "wooden-room"; Background = "public/media/rooms/building/wooden-room-environment.png"; Output = "public/media/rooms/building/building-fire.mp4"; CropX = 220; FireWidth = 260; AnchorX = 520; AnchorY = 430; SmokeWidth = 560 },
  @{ Name = "gas-station"; Background = "public/media/rooms/gas-station/gas-station-environment.png"; Output = "public/media/rooms/gas-station/gas-station-fire.mp4"; CropX = 420; FireWidth = 250; AnchorX = 640; AnchorY = 440; SmokeWidth = 520 },
  @{ Name = "kitchen"; Background = "public/media/rooms/kitchen/kitchen-environment.png"; Output = "public/media/rooms/kitchen/kitchen-fire.mp4"; CropX = 170; FireWidth = 220; AnchorX = 770; AnchorY = 355; SmokeWidth = 500 },
  @{ Name = "warehouse"; Background = "public/media/rooms/warehouse/warehouse-environment.png"; Output = "public/media/rooms/warehouse/warehouse-fire.mp4"; CropX = 520; FireWidth = 300; AnchorX = 360; AnchorY = 510; SmokeWidth = 620 },
  @{ Name = "electrical-panel"; Background = "public/media/rooms/electrical-panel/electrical-panel-environment.png"; Output = "public/media/rooms/electrical-panel/electrical-panel-fire.mp4"; CropX = 400; FireWidth = 185; AnchorX = 640; AnchorY = 420; SmokeWidth = 450 },
  @{ Name = "industrial"; Background = "public/media/rooms/industrial/industrial-environment.png"; Output = "public/media/rooms/industrial/industrial-fire.mp4"; CropX = 320; FireWidth = 290; AnchorX = 530; AnchorY = 490; SmokeWidth = 560 }
)

foreach ($room in $rooms) {
  $background = Join-Path $root $room.Background
  $output = Join-Path $root $room.Output
  if (-not (Test-Path -LiteralPath $background)) { throw "Missing room background: $background" }
  $backgroundFilter = if ($room.Name -eq "transformer") {
    "scale=1280:-1,crop=1280:720:0:55"
  } else {
    "scale=1280:720:flags=lanczos"
  }

  $fireHeight = [int][Math]::Round($room.FireWidth * 1.2)
  $fireX = [int][Math]::Round($room.AnchorX - $room.FireWidth / 2)
  $fireY = [int][Math]::Round($room.AnchorY - $fireHeight)
  $smokeHeight = [int][Math]::Round($room.SmokeWidth * 0.5625)
  $smokeX = [int][Math]::Round($room.AnchorX - $room.SmokeWidth / 2)
  $smokeY = [Math]::Max(0, [int][Math]::Round($fireY - $smokeHeight * 0.62))
  $destination = if ($PreviewOnly) {
    Join-Path $work "$($room.Name)-preview.mp4"
  } else {
    Join-Path $work "$($room.Name)-fire.mp4"
  }

  $filter = "[0:v]$backgroundFilter,eq=brightness=-0.06:contrast=1.06:saturation=0.92,zoompan=z='min(zoom+0.00005,1.012)':d=1:s=1280x720:fps=24[bg];" +
    "[1:v]trim=duration=8,setpts=PTS-STARTPTS,crop=600:720:$($room.CropX):0,scale=$($room.FireWidth):$fireHeight,format=rgba,colorkey=0x000000:0.44:0.08,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*min(1,min(X/28,min((W-X)/28,min(Y/22,(H-Y)/22))))'[fire];" +
    "[bg][fire]overlay=$fireX`:$fireY`:format=auto:shortest=1[hot];" +
    "[2:v]trim=duration=8,setpts=PTS-STARTPTS,scale=$($room.SmokeWidth):$smokeHeight,format=rgba,colorkey=0x000000:0.42:0.08,colorchannelmixer=aa=0.62[smoke];" +
    "[hot][smoke]overlay=$smokeX`:$smokeY`:format=auto:shortest=1,format=yuv420p[out]"

  Write-Host "Rendering $($room.Name) at the transformer/equipment ignition point..."
  $ffArgs = @(
    "-y", "-loglevel", "warning",
    "-loop", "1", "-framerate", "24", "-i", $background,
    "-stream_loop", "-1", "-i", $flames,
    "-stream_loop", "-1", "-i", $smoke,
    "-filter_complex", $filter,
    "-map", "[out]", "-t", "8", "-an",
    "-c:v", "h264_nvenc", "-preset", "p6", "-tune", "hq", "-rc", "vbr", "-cq", "19", "-b:v", "0",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", $destination
  )
  & ffmpeg @ffArgs
  if ($LASTEXITCODE -ne 0) { throw "GPU render failed for $($room.Name) with exit code $LASTEXITCODE" }
}

Write-Host "Rendered $($rooms.Count) distinct room clips into $work"
