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
      in
      {
        devShells.default = pkgs.mkShell {
          packages = with pkgs; [
            gnumake
            nodejs_latest
          ];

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
      }
    );
}
