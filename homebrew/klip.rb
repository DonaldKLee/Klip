# The Homebrew cask for Klip. It lives in a tap repository named DonaldKLee/homebrew-klip,
# at Casks/klip.rb, so people can run:
#   brew install --cask DonaldKLee/klip/klip
# To release a new version: upload Klip-arm64.dmg to the GitHub release, then change `version`
# and `sha256` (shasum -a 256 Klip-arm64.dmg). scripts/update-cask.sh does both.
cask "klip" do
  version "0.1.0"
  sha256 "d1af02a93d2e64b61de03bb94227fe6aa1b4a2159ccbcd4d39c64ac7eb9a4ee0"

  url "https://github.com/DonaldKLee/Klip/releases/download/v#{version}/Klip-arm64.dmg"
  name "Klip"
  desc "Ghosts that do the work in your Mac apps, with your approval"
  homepage "https://github.com/DonaldKLee/Klip"

  depends_on arch: :arm64
  depends_on macos: ">= :sonoma"

  app "Klip.app"

  # Not notarized yet: clear the download flag so it opens without "Open Anyway".
  postflight do
    system_command "/usr/bin/xattr",
                   args: ["-dr", "com.apple.quarantine", "#{appdir}/Klip.app"],
                   must_succeed: false
  end

  zap trash: [
    "~/Library/Application Support/Klip",
    "~/Library/Preferences/dev.kirogo.app.plist",
  ]

  caveats <<~EOS
    Klip drives an agent CLI you already use. Sign in to one first, for example:
      kiro-cli login
    Then open Klip and click Try a practice task.
  EOS
end
