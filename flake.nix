{
  description = "Qiita";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { nixpkgs, flake-utils, ... }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};

        basePackages = with pkgs; [
          gnumake
          nodejs_latest
        ];
      in
      {
        devShells.default = pkgs.mkShell {
          packages = basePackages;

          shellHook = ''
            echo ""
            echo "Qiita"
            echo "  Node : $(node --version)"
            echo "  npm  : $(npm --version)"
            echo ""
            echo "Qiita CLI:"
            echo "  npx @qiita/qiita-cli"
            echo ""
          '';
        };

        # プレビューのスクリーンショット用。CIを重くしないよう default とは分けている
        devShells.preview = pkgs.mkShell {
          packages = basePackages ++ [ pkgs.chromium ];

          CHROMIUM_PATH = "${pkgs.chromium}/bin/chromium";
          # 日本語と絵文字が文字化けしないよう、フォントを明示する
          FONTCONFIG_FILE = pkgs.makeFontsConf {
            fontDirectories = [
              pkgs.noto-fonts-cjk-sans
              pkgs.noto-fonts-color-emoji
            ];
          };
        };
      }
    );
}
