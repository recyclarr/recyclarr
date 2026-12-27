using System.IO.Abstractions;

namespace Recyclarr.Common.Extensions;

public static class FileSystemExtensions
{
    public static void CreateParentDirectory(this IFileInfo f)
    {
        var parent = f.Directory;
        parent?.Create();
    }

    extension(IDirectoryInfo dir)
    {
        public IFileInfo? YamlFile(string yamlFilenameNoExtension)
        {
            var supportedFiles = new[]
            {
                $"{yamlFilenameNoExtension}.yml",
                $"{yamlFilenameNoExtension}.yaml",
            };
            var configs = supportedFiles.Select(dir.File).Where(x => x.Exists).ToList();

            if (configs.Count > 1)
            {
                throw new ConflictingYamlFilesException(supportedFiles);
            }

            return configs.FirstOrDefault();
        }

        public long DirectorySize() =>
            dir.EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length);

        /// <summary>
        /// Deletes the directory and its contents, including read-only files, which the built-in
        /// recursive delete rejects on Windows. A symlink inside it is removed without touching
        /// what it points to.
        /// </summary>
        public void DeleteReadOnlyDirectory()
        {
            if (!dir.Exists)
            {
                return;
            }

            foreach (var subdirectory in dir.EnumerateDirectories())
            {
                if (subdirectory.LinkTarget is not null)
                {
                    subdirectory.Delete();
                    continue;
                }

                subdirectory.DeleteReadOnlyDirectory();
            }

            foreach (var fileInfo in dir.EnumerateFiles())
            {
                // Setting attributes on a symlink can change its target instead.
                if (fileInfo.LinkTarget is null)
                {
                    fileInfo.Attributes = FileAttributes.Normal;
                }

                fileInfo.Delete();
            }

            dir.Delete();
        }
    }
}
